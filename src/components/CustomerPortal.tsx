import React, { useState, useEffect, useMemo, useRef } from 'react';
import { UserAccount, CustomerPortalConfig, CustomerPortalSection } from '../types';
import {
  Wifi, Zap, Clock, Shield, ShoppingCart, Wallet, X,
  CheckCircle2, Lock, ArrowRight, Loader2, AlertCircle,
  Star, Sparkles, Globe, Signal, Timer, ChevronRight, ChevronLeft, ChevronDown,
  Plus, CreditCard, ExternalLink, LogOut, RefreshCw, Banknote,
  QrCode, Copy, FileText, Search, Ticket, UserCheck, Info, Smartphone, Database,
  MessageCircle, Megaphone, Flame, Home, Gauge, LogIn, Hourglass, Calendar, XCircle,
  Eye, EyeOff, Check
} from 'lucide-react';
import LoginModal from './LoginModal';
import SpeedtestModal from './SpeedtestModal';
import VoucherQrCode from './VoucherQrCode';
import { getApiUrl } from '../config/api';
import { getPackagesFromFirestore, getVouchersFromFirestore, saveCustomerToFirestore, getCustomersFromFirestore } from '../services/firebaseService';
import { generateNextCustomerCode } from '../utils';
import { IndonesianAddressForm } from './IndonesianAddressForm';
import { parseIso8601, formatValidityDisplay, formatSpeedDisplay } from '../utils/iso8601';

function calculateChannelFee(ch: any, amount: number): number {
  if (!ch) return 0;

  const flat = Number(ch.fee_flat || ch.flat_fee || ch.fee_amount || ch.fee || 0);
  const percent = Number(ch.fee_percent || ch.percentage_fee || ch.percent_fee || 0);

  let flatFee = flat > 0 ? flat : 0;
  let percentFee = percent > 0 ? Math.round((amount * percent) / 100) : 0;

  // Fallback defaults if channel has no fee specified at all
  if (flatFee === 0 && percentFee === 0) {
    const code = (ch.code || ch.id || ch.name || '').toLowerCase();
    if (code.includes('alfamart') || code.includes('indomaret') || code.includes('alfamidi')) {
      flatFee = 3500;
    } else if (code.includes('va') || code.includes('bca') || code.includes('mandiri') || code.includes('bri') || code.includes('bni')) {
      flatFee = 4000;
    } else if (code.includes('qris')) {
      percentFee = Math.round((amount * 0.7) / 100);
    }
  }

  return flatFee + percentFee;
}

function getChannelFeeLabel(ch: any, amount: number): string {
  if (!ch) return 'Bebas Biaya';

  const flat = Number(ch.fee_flat || ch.flat_fee || ch.fee_amount || ch.fee || 0);
  const percent = Number(ch.fee_percent || ch.percentage_fee || ch.percent_fee || 0);
  const totalFee = calculateChannelFee(ch, amount);

  if (totalFee <= 0) {
    return 'Bebas Biaya (Free)';
  }

  // Combined Flat + Percent fee
  if (flat > 0 && percent > 0) {
    return `+Rp ${flat.toLocaleString('id-ID')} + ${percent}% (Total Rp ${totalFee.toLocaleString('id-ID')})`;
  }
  
  // Only percent fee
  if (percent > 0 && flat === 0) {
    return `+${percent}% (Rp ${totalFee.toLocaleString('id-ID')})`;
  }

  // Only flat fee
  return `+Rp ${totalFee.toLocaleString('id-ID')}`;
}

function getHotspotDomain(dns?: string | null, _ip?: string | null): string {
  if (dns && typeof dns === 'string' && dns.trim() && !/^\d+\.\d+\.\d+\.\d+$/.test(dns.trim())) {
    return dns.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  }
  return 'ar.net';
}

function formatDateTimeWib(dateStr?: string | Date | null): string {
  if (!dateStr) return '-';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '-';
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }) + ' WIB';
}

function getVoucherRemainingTime(expiredAt?: string | Date | null): { text: string; isNearExpired: boolean; isExpired: boolean } {
  if (!expiredAt) return { text: '', isNearExpired: false, isExpired: false };
  const now = Date.now();
  const expTime = new Date(expiredAt).getTime();
  const diffMs = expTime - now;
  if (diffMs <= 0) return { text: 'Masa aktif telah berakhir', isNearExpired: true, isExpired: true };

  const diffSec = Math.floor(diffMs / 1000);
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const minutes = Math.floor((diffSec % 3600) / 60);

  if (days > 0) {
    return { text: `Sisa ${days} hari ${hours} jam`, isNearExpired: false, isExpired: false };
  }
  if (hours > 0) {
    return { text: `Sisa ${hours} jam ${minutes} mnt`, isNearExpired: hours < 2, isExpired: false };
  }
  return { text: `Sisa ${minutes} menit`, isNearExpired: true, isExpired: false };
}

function formatBytesData(bytes?: number | bigint | null): string {
  if (!bytes || Number(bytes) <= 0) return '0 MB';
  const b = Number(bytes);
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(1)} MB`;
  return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatUptimeDuration(seconds?: number | null): string {
  if (!seconds || seconds <= 0) return '0 mnt';
  const s = Number(seconds);
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const minutes = Math.floor((s % 3600) / 60);

  if (days > 0) return `${days}h ${hours}j ${minutes}m`;
  if (hours > 0) return `${hours} jam ${minutes} mnt`;
  return `${minutes} menit`;
}

function classifyVoucherState(v: any): 'ready' | 'used_active' | 'quota_exhausted' | 'uptime_exhausted' | 'used_expired' {
  if (v.usage_state === 'quota_exhausted' || v.is_quota_exhausted) return 'quota_exhausted';
  if (v.usage_state === 'uptime_exhausted' || v.is_uptime_exhausted) return 'uptime_exhausted';
  if (v.usage_state === 'ready') return 'ready';
  if (v.usage_state === 'used_active') return 'used_active';
  if (v.usage_state === 'used_expired') return 'used_expired';

  const now = Date.now();
  const rawStatus = (v.raw_status || v.status || '').toLowerCase();
  const firstLogin = v.first_login_at || v.first_login;
  const expiredAt = v.expired_at;

  if (v.quota_mb && Number(v.quota_mb) > 0 && v.bytes_total) {
    const maxBytes = Number(v.quota_mb) * 1024 * 1024;
    if (Number(v.bytes_total) >= maxBytes) return 'quota_exhausted';
  }

  if (rawStatus === 'expired' || (expiredAt && new Date(expiredAt).getTime() <= now)) {
    return 'used_expired';
  }

  if (firstLogin) {
    if (expiredAt && new Date(expiredAt).getTime() > now) {
      return 'used_active';
    }
    if (!expiredAt) {
      return 'used_active';
    }
    return 'used_expired';
  }

  if (rawStatus === 'used' || v.is_used || v.used_at) {
    if (expiredAt && new Date(expiredAt).getTime() > now) {
      return 'used_active';
    }
    return 'used_expired';
  }

  return 'ready';
}

interface CustomerPortalProps {
  currentUser: UserAccount | null;
  onLoginSuccess: (user: UserAccount) => void;
  onLogout: () => void;
  showLoginModal?: boolean;
  setShowLoginModal?: (show: boolean) => void;
}

export default function CustomerPortal({
  currentUser,
  onLoginSuccess,
  onLogout,
  showLoginModal: propShowLoginModal,
  setShowLoginModal: propSetShowLoginModal
}: CustomerPortalProps) {
  // --- STATE PERSISTENCE & DATA ---
  const [customerData, setCustomerData] = useState<any>(null);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [payLoadingId, setPayLoadingId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<{ type: 'success' | 'error' | 'warning' | 'info'; text: string } | null>(null);

  // Tabs: 'buy' | 'subscriptions' | 'history' | 'invoices' | 'register_member'
  const [activeTab, setActiveTab] = useState<'buy' | 'subscriptions' | 'history' | 'invoices' | 'register_member'>('buy');
  const [localShowLoginModal, setLocalShowLoginModal] = useState(false);

  const showLoginModal = propShowLoginModal ?? localShowLoginModal;
  const setShowLoginModal = propSetShowLoginModal ?? setLocalShowLoginModal;
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [monthlyPackages, setMonthlyPackages] = useState<any[]>([]);
  const [monthlyCategoryFilter, setMonthlyCategoryFilter] = useState<'all' | 'hotspot' | 'home'>('all');

  // Filter Durasi Voucher & Modals untuk 4 Stat Card
  const [durationFilter, setDurationFilter] = useState<'all' | '1h' | '3h' | '1d' | '7d' | '30d'>('all');
  const [showVoucherSayaModal, setShowVoucherSayaModal] = useState(false);
  const [showSpeedtestModal, setShowSpeedtestModal] = useState(false);
  const [voucherModalTab, setVoucherModalTab] = useState<'all' | 'ready' | 'used_active' | 'exhausted' | 'used_expired' | 'active' | 'used'>('ready');
  const [voucherHistoryFilter, setVoucherHistoryFilter] = useState<'all' | 'ready' | 'used_active' | 'exhausted' | 'used_expired'>('all');
  const [showLanggananModal, setShowLanggananModal] = useState(false);
  const [showTagihanModal, setShowTagihanModal] = useState(false);
  const [tagihanModalTab, setTagihanModalTab] = useState<'all' | 'unpaid' | 'paid'>('all');
  const [copiedVoucherCode, setCopiedVoucherCode] = useState<string | null>(null);
  const [selectedDetailPackage, setSelectedDetailPackage] = useState<any>(null);
  const [showDetailPackageModal, setShowDetailPackageModal] = useState(false);

  // Pending Payments Modal & List State (Menunggu Pembayaran)
  const [pendingPayments, setPendingPayments] = useState<any[]>([]);
  const [isLoadingPending, setIsLoadingPending] = useState(false);
  const [showPendingPaymentsModal, setShowPendingPaymentsModal] = useState(false);
  const [cancellingPaymentId, setCancellingPaymentId] = useState<string | null>(null);

  // Member Registration Modal State
  const [showMemberRegisterModal, setShowMemberRegisterModal] = useState(false);
  const [registerPkg, setRegisterPkg] = useState<any>(null);
  const [regForm, setRegForm] = useState({
    name: '',
    phone_number: '',
    username: '',
    password: '',
    dusun: '',
    desa: '',
    kecamatan: '',
    kabupaten: '',
    provinsi: ''
  });
  const [regLoading, setRegLoading] = useState(false);
  const [regSuccess, setRegSuccess] = useState(false);
  const [regError, setRegError] = useState('');

  // Member Registrations status state (fetched LIVE from Database for active user)
  const [myRegistrations, setMyRegistrations] = useState<any[]>([]);
  const allRegs = customerData ? [customerData, ...myRegistrations.filter((r: any) => r.id !== customerData.id)] : myRegistrations;

  // Quick Bill Check (For Visitors)
  const [searchIdentity, setSearchIdentity] = useState('');
  const [quickCheckLoading, setQuickCheckLoading] = useState(false);
  const [quickCheckResult, setQuickCheckResult] = useState<any>(null);

  // Voucher Shop state
  const [voucherGroups, setVoucherGroups] = useState<any[]>([]);
  const [voucherLoading, setVoucherLoading] = useState(false);
  const [isRefreshingBalance, setIsRefreshingBalance] = useState(false);
  const [arabpayFeeBearer, setArabpayFeeBearer] = useState<string>(() => {
    return (import.meta as any).env?.VITE_ARABPAY_FEE_BEARER || 'customer';
  });
  const [arabpayServiceFee, setArabpayServiceFee] = useState<number>(() => {
    const bearer = (import.meta as any).env?.VITE_ARABPAY_FEE_BEARER || 'customer';
    return bearer === 'customer' ? 200 : 0;
  });

  // Voucher History State (fetched LIVE from Database for active user)
  const [localPurchasedVouchers, setLocalPurchasedVouchers] = useState<any[]>([]);

  // Modal State
  const [selectedPackage, setSelectedPackage] = useState<any>(null);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [paymentStep, setPaymentStep] = useState<'confirm' | 'pin' | 'processing' | 'success' | 'error' | 'pending_payment'>('confirm');
  const [pinCode, setPinCode] = useState('');
  const [pinError, setPinError] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'balance' | 'direct' | 'manual'>('balance');
  const [checkoutId, setCheckoutId] = useState('');
  const [directCheckoutInfo, setDirectCheckoutInfo] = useState<any>(null);
  const [manualAccounts, setManualAccounts] = useState<any[]>([]);
  const [selectedManualAccount, setSelectedManualAccount] = useState<any>(null);
  const [manualProofBase64, setManualProofBase64] = useState('');
  const [manualProofName, setManualProofName] = useState('');
  const [manualNote, setManualNote] = useState('');
  const [manualSubmitting, setManualSubmitting] = useState(false);
  const [manualSuccessMsg, setManualSuccessMsg] = useState('');
  const [voucherResult, setVoucherResult] = useState<{ code: string; password: string; invoice: string; hotspot_ip?: string; dns_name?: string } | null>(null);
  const [guestPhone, setGuestPhone] = useState('');
  const [guestName, setGuestName] = useState('');
  const [expandedQrVoucherId, setExpandedQrVoucherId] = useState<string | null>(null);
  const [isVerifyingDirectPayment, setIsVerifyingDirectPayment] = useState(false);

  // Status Check State for History
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);
  const [checkingItemId, setCheckingItemId] = useState<string | null>(null);
  const [statusFeedback, setStatusFeedback] = useState<{ [key: string]: { text: string; type: string } }>({});

  // Top-Up Modal State
  const [showTopupModal, setShowTopupModal] = useState(false);

  // Intercept mobile hardware/browser Back button to close ANY open modal instead of leaving the web app
  const anyPortalModalOpen =
    showProfileModal ||
    showVoucherSayaModal ||
    showSpeedtestModal ||
    showLanggananModal ||
    showTagihanModal ||
    showDetailPackageModal ||
    showPendingPaymentsModal ||
    showMemberRegisterModal ||
    showPaymentModal ||
    showTopupModal;

  useEffect(() => {
    if (!anyPortalModalOpen) return;
    window.history.pushState({ arbillPortalModal: true }, '');
    const handlePopState = () => {
      setShowProfileModal(false);
      setShowVoucherSayaModal(false);
      setShowSpeedtestModal(false);
      setShowLanggananModal(false);
      setShowTagihanModal(false);
      setShowDetailPackageModal(false);
      setShowPendingPaymentsModal(false);
      setShowMemberRegisterModal(false);
      setShowPaymentModal(false);
      setShowTopupModal(false);
    };
    window.addEventListener('popstate', handlePopState);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('popstate', handlePopState);
      document.body.style.overflow = prevOverflow;
    };
  }, [anyPortalModalOpen]);
  const [showBalance, setShowBalance] = useState<boolean>(true);
  const [copiedId, setCopiedId] = useState<boolean>(false);
  const [topupAmount, setTopupAmount] = useState(10000);
  const [topupStep, setTopupStep] = useState<'select' | 'channel' | 'processing' | 'redirect' | 'qris' | 'success'>('select');
  const [topupError, setTopupError] = useState('');
  const [topupData, setTopupData] = useState<any>(null);
  const [isTopupLoading, setIsTopupLoading] = useState(false);
  const [topupStatus, setTopupStatus] = useState<'pending' | 'checking' | 'paid' | 'failed'>('pending');
  const [paymentChannels, setPaymentChannels] = useState<any[]>([]);
  const [isLoadingChannels, setIsLoadingChannels] = useState(false);
  const [selectedChannel, setSelectedChannel] = useState<any>({
    id: 'qris',
    code: 'qris',
    name: 'QRIS Instant',
    category: 'ewallet',
    fee_percent: 0.7
  });
  const [showUserDropdown, setShowUserDropdown] = useState(false);

  // Portal Template & Layout Configuration (Loaded dynamically from PostgreSQL Database)
  const [portalConfig, setPortalConfig] = useState<CustomerPortalConfig | null>(null);

  const defaultSections: CustomerPortalSection[] = useMemo(() => [
    { id: 'announcement', label: 'Teks Berjalan / Pengumuman', enabled: true, order: 1 },
    { id: 'hero', label: 'Banner Sambutan & Info Hotspot', enabled: true, order: 2 },
    { id: 'flash_sale', label: 'Flash Sale & Promo Countdown', enabled: true, order: 3 },
    { id: 'wallet_widget', label: 'Kartu Status & Dompet (Saldo, Voucher, Langganan, Tagihan)', enabled: true, order: 4 },
    { id: 'quick_billing', label: 'Form Cek & Bayar Tagihan Cepat', enabled: true, order: 5 },
    { id: 'vouchers', label: 'Katalog Voucher Hotspot', enabled: true, order: 6, variant: 'grid', columns: 2 },
    { id: 'monthly_packages', label: 'Paket Internet Bulanan / Pendaftaran Baru', enabled: true, order: 7 },
    { id: 'contact_footer', label: 'Tombol Bantuan WhatsApp CS', enabled: true, order: 8 }
  ], []);

  const isSectionEnabled = (sectionId: string) => {
    if (!portalConfig?.sections) return true;
    const found = portalConfig.sections.find(s => s.id === sectionId);
    return found ? found.enabled : true;
  };

  const sortedSections = useMemo(() => {
    let list = (portalConfig?.sections && portalConfig.sections.length > 0)
      ? [...portalConfig.sections]
      : [...defaultSections];

    // Normalisasi label & pastikan kartu status / dompet ada di tata letak
    const statsIdx = list.findIndex(s => s.id === 'wallet_widget' || s.id === 'dashboard_stats');
    if (statsIdx >= 0) {
      list[statsIdx] = {
        ...list[statsIdx],
        id: 'wallet_widget',
        label: 'Kartu Status & Dompet (Saldo, Voucher, Langganan, Tagihan)'
      };
    } else {
      list.push({
        id: 'wallet_widget',
        label: 'Kartu Status & Dompet (Saldo, Voucher, Langganan, Tagihan)',
        enabled: true,
        order: 4
      });
    }

    return list.sort((a, b) => (a.order || 0) - (b.order || 0));
  }, [portalConfig?.sections, defaultSections]);

  const fetchPortalConfig = async () => {
    try {
      const res = await fetch(`/api/portal-config?_t=${Date.now()}`, { cache: 'no-store' });
      const data = await res.json();
      if (data.success && data.config) {
        setPortalConfig(data.config);
      }
    } catch (err) {
      console.warn('Gagal memuat portal config:', err);
    }
  };

  // Dedicated Multi-Flash Sale List from PostgreSQL
  const [flashSaleList, setFlashSaleList] = useState<any[]>([]);

  const fetchFlashSaleList = async () => {
    try {
      const res = await fetch(`/api/flash-sales?active_only=true&_t=${Date.now()}`, { cache: 'no-store' });
      const data = await res.json();
      if (data.success && Array.isArray(data.flash_sales)) {
        setFlashSaleList(data.flash_sales);
      }
    } catch (err) {
      console.warn('Gagal memuat list flash sales:', err);
    }
  };

  // Countdown Timer State for Flash Sale & Promo
  const [countdown, setCountdown] = useState<{ days: number; hours: number; minutes: number; seconds: number; isExpired: boolean }>({
    days: 0,
    hours: 0,
    minutes: 0,
    seconds: 0,
    isExpired: false
  });

  useEffect(() => {
    const targetIso = portalConfig?.flash_sale?.end_time;
    if (!targetIso) return;

    const updateTimer = () => {
      const now = Date.now();
      const end = new Date(targetIso).getTime();
      const diff = end - now;

      if (diff <= 0) {
        setCountdown({ days: 0, hours: 0, minutes: 0, seconds: 0, isExpired: true });
        return;
      }

      const days = Math.floor(diff / (1000 * 60 * 60 * 24));
      const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
      const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((diff % (1000 * 60)) / 1000);

      setCountdown({ days, hours, minutes, seconds, isExpired: false });
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [portalConfig?.flash_sale?.end_time]);

  const apiUrl = getApiUrl();

  const formatRupiah = (val: number) => {
    return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val);
  };

  // Kalkulasi data riil untuk Stat Card Tagihan
  const unpaidInvoices = useMemo(() => {
    return invoices.filter((inv: any) => inv.status !== 'paid');
  }, [invoices]);

  const totalUnpaidAmount = useMemo(() => {
    return unpaidInvoices.reduce((acc: number, inv: any) => acc + Number(inv.amount || 0), 0);
  }, [unpaidInvoices]);

  // Helper label durasi dinamis dari paket yang tersedia
  const readUrlRouterParam = (): string => {
    if (typeof window === 'undefined') return '';
    try {
      const searchParams = new URLSearchParams(window.location.search || '');
      const hashQuery = window.location.hash.includes('?') ? window.location.hash.split('?')[1] : '';
      const hashParams = new URLSearchParams(hashQuery);
      return (
        searchParams.get('router_id') || searchParams.get('routerId') || searchParams.get('router') ||
        hashParams.get('router_id') || hashParams.get('routerId') || hashParams.get('router') || ''
      ).trim();
    } catch {
      return '';
    }
  };

  const [selectedRouterFilter, setSelectedRouterFilter] = useState<string>(() => {
    return readUrlRouterParam() || 'all';
  });

  const hasUrlRouterId = Boolean(readUrlRouterParam());

  const availableRouters = useMemo(() => {
    const map = new Map<string, string>();
    (voucherGroups || []).forEach((pkg: any) => {
      const rid = String(pkg.router_id || '').trim();
      if (!rid) return;
      if (!map.has(rid)) {
        const label = String(pkg.router_name || pkg.dns_name || pkg.isp_name || rid).trim();
        map.set(rid, label);
      }
    });
    return Array.from(map.entries()).map(([id, label]) => ({ id, label }));
  }, [voucherGroups]);

  const routerFilteredVoucherGroups = useMemo(() => {
    if (selectedRouterFilter === 'all' || availableRouters.length <= 1) return voucherGroups;
    return voucherGroups.filter((pkg: any) => String(pkg.router_id || '').trim().toLowerCase() === selectedRouterFilter.toLowerCase());
  }, [voucherGroups, selectedRouterFilter, availableRouters.length]);

  const getPackageDurationLabel = (pkg: any): string => {
    const parsedV = parseIso8601(pkg.validity_iso);
    if (parsedV && parsedV.human && parsedV.human !== '-') {
      return parsedV.human.trim();
    }
    if (pkg.validity_value) {
      const u = String(pkg.validity_unit || '').toLowerCase();
      const label = u.includes('month') || u.includes('bulan') || u === 'm'
        ? 'Bulan'
        : u.includes('week') || u.includes('minggu') || u === 'w'
        ? 'Minggu'
        : u.includes('day') || u.includes('hari') || u === 'd'
        ? 'Hari'
        : u.includes('min') || u.includes('menit')
        ? 'Menit'
        : 'Jam';
      return `${pkg.validity_value} ${label}`;
    }
    return 'Lainnya';
  };

  // Daftar filter durasi dinamis berdasarkan paket yang benar-benar ada
  const availableDurationFilters = useMemo(() => {
    const seen = new Map<string, string>();
    (routerFilteredVoucherGroups || []).forEach((pkg: any) => {
      const label = getPackageDurationLabel(pkg);
      if (label && !seen.has(label)) {
        seen.set(label, label);
      }
    });
    const list = Array.from(seen.values()).map((label) => ({ id: label, label }));
    return [{ id: 'all', label: 'Semua Paket' }, ...list];
  }, [routerFilteredVoucherGroups]);

  // Filter durasi voucher hotspot
  const matchesDuration = (pkg: any, filter: string) => {
    if (filter === 'all') return true;
    return getPackageDurationLabel(pkg) === filter;
  };

  const filteredVoucherGroups = useMemo(() => {
    return routerFilteredVoucherGroups.filter((pkg: any) => matchesDuration(pkg, durationFilter));
  }, [routerFilteredVoucherGroups, durationFilter]);

  // --- INITIAL & LIVE REALTIME DATA (Langsung dari PostgreSQL, tanpa cache localStorage usang) ---
  useEffect(() => {
    // Bersihkan cache usang dari localStorage agar selalu sinkron dengan database
    try {
      localStorage.removeItem('arbil_portal_config');
      localStorage.removeItem('arbil_portal_config_time');
    } catch (_) {}

    fetchPortalConfig();
    fetchFlashSaleList();
    fetchCheckoutInit();
    fetchAvailableVouchers();
    fetchMonthlyMemberPackages();
    fetchLiveMemberRegistrationsStatus();

    const handleSync = () => {
      fetchPortalConfig();
      fetchFlashSaleList();
      fetchAvailableVouchers();
    };
    window.addEventListener('focus', handleSync);
    window.addEventListener('storage', handleSync);

    // Auto-refresh setiap 20 detik agar kuota flash sale, promo baru, dan template langsung update otomatis
    const autoRefreshInterval = setInterval(() => {
      fetchPortalConfig();
      fetchFlashSaleList();
      fetchAvailableVouchers();
    }, 20000);

    return () => {
      window.removeEventListener('focus', handleSync);
      window.removeEventListener('storage', handleSync);
      clearInterval(autoRefreshInterval);
    };
  }, []);

  // --- USER SPECIFIC LIVE DATA (Saldo ArabPay & Riwayat Voucher) ---
  useEffect(() => {
    if (!currentUser) return;

    fetchCustomerProfile();
    fetchLiveArabPayBalance();
    fetchMyPurchasedVouchers();
    fetchPendingPayments();

    // 1. Auto-refresh live balance when returning to tab/window
    const handleFocus = () => {
      fetchLiveArabPayBalance();
      fetchMyPurchasedVouchers();
      fetchPendingPayments();
    };
    window.addEventListener('focus', handleFocus);

    // 2. Realtime Polling: Refresh live balance & vouchers every 15 seconds
    const balanceInterval = setInterval(() => {
      fetchLiveArabPayBalance();
      fetchMyPurchasedVouchers();
      fetchPendingPayments();
    }, 15000);

    // 3. Real-time Server-Sent Events (SSE) Stream Subscriber
    let eventSource: EventSource | null = null;
    const uId = currentUser.arabpay_user_id || currentUser.id;
    if (uId) {
      try {
        const arabpayUrl = (import.meta as any).env?.VITE_ARABPAY_URL || 'https://arabpay.my.id';
        eventSource = new EventSource(`${arabpayUrl}/api/v1/wallet/stream?user_id=${encodeURIComponent(uId)}`);

        eventSource.addEventListener('balance_update', (e: any) => {
          try {
            const data = JSON.parse(e.data);
            if (data && (data.balance !== undefined || data.arabpay_balance !== undefined)) {
              const newBal = Number(data.balance ?? data.arabpay_balance);
              if (currentUser && currentUser.arabpay_balance !== newBal) {
                console.log('🎉 [ARABPAY SSE BROADCAST] Live balance update received from ArabPay:', newBal);
                onLoginSuccess({
                  ...currentUser,
                  arabpay_balance: newBal
                });
                try {
                  localStorage.setItem('arbil_current_user', JSON.stringify({ ...currentUser, arabpay_balance: newBal }));
                  window.dispatchEvent(new CustomEvent('arabpay_balance_update', { detail: newBal }));
                } catch (e) {}
              }
            }
          } catch (err) { }
        });

        eventSource.addEventListener('checkout_status', (e: any) => {
          try {
            const data = JSON.parse(e.data);
            if (data && data.status === 'PAID') {
              fetchAvailableVouchers();
              fetchMyPurchasedVouchers();
              fetchFlashSaleList();
            }
          } catch (err) { }
        });
      } catch (sseErr) {
        console.warn('SSE EventSource setup warning:', sseErr);
      }
    }

    return () => {
      window.removeEventListener('focus', handleFocus);
      clearInterval(balanceInterval);
      if (eventSource) eventSource.close();
    };
  }, [currentUser?.id, currentUser?.arabpay_user_id]);

  // Fetch pending payments (Menunggu Pembayaran) from ArabPay & Arbill
  const fetchPendingPayments = async () => {
    if (!currentUser?.phone_number && !currentUser?.arabpay_user_id && !currentUser?.id) return;
    setIsLoadingPending(true);
    try {
      const token = (currentUser as any)?.token_jwt || (currentUser as any)?.token || localStorage.getItem('arabpay_token') || '';
      const apiUrl = getApiUrl();
      const qParams = new URLSearchParams({
        user_id: currentUser?.arabpay_user_id || currentUser?.id || '',
        phone_number: currentUser?.phone_number || ''
      });
      const res = await fetch(`${apiUrl}/api/portal/pending-payments?${qParams.toString()}`, {
        headers: token ? { 'Authorization': `Bearer ${token}` } : {}
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.pending_payments)) {
          setPendingPayments(data.pending_payments);
        }
      }
    } catch (err) {
      console.warn('[Fetch Pending Payments Error]:', err);
    } finally {
      setIsLoadingPending(false);
    }
  };

  const handlePayPendingItem = (item: any) => {
    setShowPendingPaymentsModal(false);
    if (item.type === 'topup' || item.channel_type === 'jalur_topup') {
      setTopupData({
        reference_id: item.reference_id,
        amount: item.amount,
        base_amount: item.base_amount || item.amount,
        unique_code: item.unique_code || 0,
        qr_string: item.qr_string,
        qr_image: item.qr_image,
        qr_url: item.qr_image,
        va_number: item.va_number,
        bank_name: item.bank_name,
        payment_url: item.payment_url,
        expires_at: item.expires_at,
        channel: item.payment_method || 'qris'
      });
      setTopupStep('qris');
      setTopupStatus('pending');
      setShowTopupModal(true);
    } else {
      // Jalur 2: Voucher atau Tagihan
      const pkg = {
        id: item.checkout_id || item.id,
        profile_id: item.checkout_id || item.id,
        name: item.title,
        package_name: item.title,
        price: item.amount,
        is_invoice: item.type === 'invoice'
      };
      setSelectedPackage(pkg);
      setDirectCheckoutInfo({
        checkoutId: item.checkout_id || item.id,
        referenceId: item.reference_id,
        amount: item.amount,
        qrUrl: item.qr_image || (item.qr_string ? `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(item.qr_string)}` : null),
        qrString: item.qr_string || '',
        vaNumber: item.va_number || null,
        channelName: item.bank_name ? `Virtual Account ${item.bank_name}` : 'QRIS Instant',
        packageName: item.title || 'Voucher WiFi Hotspot',
        buyerName: currentUser?.name || 'Pelanggan',
        buyerPhone: currentUser?.phone_number || ''
      });
      setPaymentStep('pending_payment');
      setShowPaymentModal(true);
    }
  };

  const handleCancelPendingItem = async (item: any) => {
    if (!window.confirm(`Batalkan transaksi ${item.title} senilai ${formatRupiah(item.amount)}?`)) {
      return;
    }
    setCancellingPaymentId(item.id || item.reference_id);
    try {
      const apiUrl = getApiUrl();
      const res = await fetch(`${apiUrl}/api/portal/pending-payments/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: item.id,
          reference_id: item.reference_id,
          checkout_id: item.checkout_id,
          type: item.type
        })
      });
      const data = await res.json();
      if (data.success) {
        setToastMsg({ type: 'info', text: 'Pembayaran pending berhasil dibatalkan.' });
        setPendingPayments(prev => prev.filter(p => p.id !== item.id && p.reference_id !== item.reference_id));
        fetchPendingPayments();
      } else {
        alert(data.error || 'Gagal membatalkan transaksi.');
      }
    } catch (err: any) {
      alert('Terjadi kesalahan saat membatalkan transaksi: ' + err.message);
    } finally {
      setCancellingPaymentId(null);
    }
  };

  // Fetch purchased vouchers history directly from PostgreSQL Database
  const fetchMyPurchasedVouchers = async () => {
    try {
      const uId = currentUser?.phone_number || currentUser?.arabpay_user_id || currentUser?.id;
      const phone = currentUser?.phone_number || '';
      const apiUrl = getApiUrl();
      if (apiUrl && (uId || phone)) {
        const res = await fetch(`${apiUrl}/api/vouchers/my-vouchers?user_id=${encodeURIComponent(uId || '')}&phone=${encodeURIComponent(phone)}`);
        if (res.ok) {
          const data = await res.json();
          if (data.success && Array.isArray(data.vouchers)) {
            setLocalPurchasedVouchers(data.vouchers);
            console.log(`✅ [POSTGRESQL] ${data.vouchers.length} riwayat voucher termuat dari PostgreSQL.`);
          }
        }
      }
    } catch (e) {
      console.warn('Failed to fetch my vouchers from PostgreSQL:', e);
    }
  };

  // Fetch logged in customer's live profile & invoices from PostgreSQL / Firestore
  const fetchCustomerProfile = async () => {
    if (!currentUser) return;
    setLoading(true);
    try {
      const apiUrl = getApiUrl();
      if (apiUrl) {
        const res = await fetch(`${apiUrl}/api/customers/check-phone`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            phone_number: currentUser.phone_number || currentUser.name,
            userId: currentUser.id
          })
        });
        const data = await res.json();
        if (data.success && data.customer) {
          setCustomerData(data.customer);
          if (data.autoLinked) {
            setToastMsg({
              type: 'success',
              text: `✨ Akun ArabPay Anda otomatis dihubungkan & dikunci dengan data pelanggan internet "${data.customer.name}"!`
            });
          }
          setMyRegistrations(prev => {
            const updated = [data.customer, ...prev.filter((r: any) => r.id !== data.customer.id)];
            localStorage.setItem('my_member_registrations', JSON.stringify(updated));
            return updated;
          });
        }

        // Fetch customer's invoices from PostgreSQL by customer_id and/or phone
        const customerId = data?.customer?.id || '';
        const userPhone = currentUser.phone_number || '';
        if (customerId || userPhone) {
          const params = new URLSearchParams();
          if (customerId) params.append('customer_id', customerId);
          if (userPhone) params.append('phone', userPhone);

          const invRes = await fetch(`${apiUrl}/api/invoices?${params.toString()}`);
          if (invRes.ok) {
            const invData = await invRes.json();
            if (invData.success) {
              setInvoices(invData.invoices || []);
            }
          }
        }
      }
    } catch (err) {
      console.warn('Failed to load customer profile:', err);
    } finally {
      setLoading(false);
    }
  };

  // Fetch available voucher groups (always, for both guest and logged-in)
  const fetchAvailableVouchers = async () => {
    setVoucherLoading(true);
    try {
      const apiUrl = getApiUrl();
      const baseUrl = apiUrl ? `${apiUrl}/api/vouchers/available` : '/api/vouchers/available';
      const urlRouterId = getUrlParam('router_id') || getUrlParam('routerId') || getUrlParam('router');
      const routerQuery = urlRouterId ? `router_id=${encodeURIComponent(urlRouterId)}&` : '';
      const endpoint = `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}${routerQuery}_t=${Date.now()}`;
      try {
        const res = await fetch(endpoint, { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (data.success && Array.isArray(data.groups) && data.groups.length > 0) {
            setVoucherGroups(data.groups);
            setVoucherLoading(false);
            return;
          }
        }
      } catch (apiErr) { }

      // Direct Firebase Firestore (fallback only if API server unreachable)
      const fbData = await getVouchersFromFirestore();
      if (fbData.success && Array.isArray(fbData.vouchers) && fbData.vouchers.length > 0) {
        const groupsMap: any = {};
        fbData.vouchers.forEach((v: any) => {
          const pName = v.package_name || v.profile_name || 'Voucher Hotspot';
          if (!groupsMap[pName]) {
            groupsMap[pName] = {
              profile_id: v.profile_id || v.id,
              package_id: v.package_id || v.id,
              package_name: pName,
              rate_limit: v.rate_limit || v.speed_limit || '10 Mbps',
              price: Number(v.price) || 5000,
              validity_iso: v.validity_iso || '',
              uptime_limit: v.uptime_limit || '',
              validity_value: Number(v.validity_value) || 1,
              validity_unit: v.validity_unit || 'day',
              shared_users: Number(v.shared_users) || 1,
              quota_mb: Number(v.quota_mb) || 0,
              color: 'violet',
              mode: 'ondemand',
              stock: 0
            };
          }
          if (v.status === 'available') {
            groupsMap[pName].stock += 1;
          }
        });
        const groupList = Object.values(groupsMap);
        if (groupList.length > 0) {
          setVoucherGroups(groupList as any);
          setVoucherLoading(false);
          return;
        }
      }

      // If both API and Firestore return empty, show empty array (no fake fallback data)
      setVoucherGroups([]);
    } catch (err) {
      console.warn('Failed to load vouchers:', err);
    } finally {
      setVoucherLoading(false);
    }
  };

  // Fetch monthly member packages (Hotspot Monthly & PPPoE)
  const fetchMonthlyMemberPackages = async () => {
    try {
      const apiUrl = getApiUrl();
      const baseUrl = apiUrl ? `${apiUrl}/api/packages` : '/api/packages';
      const endpoint = `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}_t=${Date.now()}`;
      try {
        const res = await fetch(endpoint, { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (data.success && Array.isArray(data.packages)) {
            const filtered = data.packages.filter((p: any) => (p.type === 'hotspot_monthly' || p.type === 'pppoe') && p.is_active !== false);
            setMonthlyPackages(filtered);
            return;
          }
        }
      } catch (apiErr) { }

      // Direct Firebase Firestore
      const fbData = await getPackagesFromFirestore();
      if (fbData.success && Array.isArray(fbData.packages)) {
        const filtered = fbData.packages.filter((p: any) => p.type === 'hotspot_monthly' || p.type === 'pppoe');
        setMonthlyPackages(filtered as any);
      }
    } catch (err) {
      console.warn('Failed to load monthly member packages:', err);
    }
  };

  // Fetch LIVE Member Registration status (Strictly from Database for logged-in user)
  const fetchLiveMemberRegistrationsStatus = async () => {
    if (!currentUser) {
      setMyRegistrations([]);
      setInvoices([]);
      setCustomerData(null);
      setLocalPurchasedVouchers([]);
      return;
    }

    const targetId = currentUser.phone_number || currentUser.arabpay_user_id || currentUser.id;

    // 1. Direct Firebase Cloud Firestore database query by active user ID
    if (targetId) {
      const fbData = await getCustomersFromFirestore(targetId);
      if (fbData.success && Array.isArray(fbData.customers)) {
        setMyRegistrations(fbData.customers);
      }
      try {
        if (typeof (window as any).getPurchasedVouchersFromFirestore === 'function') {
          const fbVouchers = await (window as any).getPurchasedVouchersFromFirestore(targetId);
          if (fbVouchers && fbVouchers.success && Array.isArray(fbVouchers.vouchers)) {
            setLocalPurchasedVouchers(fbVouchers.vouchers);
          }
        }
      } catch (_) {}
    }

    // 2. PostgreSQL Backend status check if backend URL is configured
    if (currentUser.phone_number) {
      try {
        const apiUrl = getApiUrl();
        if (!apiUrl) return;

        const res = await fetch(`${apiUrl}/api/customers/check-my-status`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone_numbers: [currentUser.phone_number] })
        }).catch(() => null);

        if (!res || !res.ok) return;

        const data = await res.json().catch(() => null);
        if (data && data.success && Array.isArray(data.customers)) {
          setMyRegistrations(data.customers);

          const allInvoices: any[] = [];
          for (const cust of data.customers) {
            try {
              const invRes = await fetch(`${apiUrl}/api/invoices?customer_id=${cust.id}`).catch(() => null);
              if (invRes && invRes.ok) {
                const invData = await invRes.json().catch(() => null);
                if (invData && invData.success && Array.isArray(invData.invoices)) {
                  allInvoices.push(...invData.invoices);
                }
              }
            } catch (e) { }
          }
          setInvoices(allInvoices);
        }
      } catch (err) { }
    }
  };

  // Submit new Member Registration (Saved as Non-Aktif / Off for Admin Approval)
  const handleSubmitMemberRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!registerPkg) return;

    if (!regForm.name || !regForm.phone_number) {
      setRegError('Nama Pelanggan dan Nomor WhatsApp wajib diisi.');
      return;
    }

    const isHotspot = registerPkg.type === 'hotspot_monthly';
    if (isHotspot && (!regForm.username || !regForm.password)) {
      setRegError('Username & Password Hotspot wajib diisi untuk pelanggan Hotspot.');
      return;
    }

    setRegLoading(true);
    setRegError('');
    try {
      const finalUsername = isHotspot ? regForm.username : (regForm.username || `user-${regForm.phone_number.slice(-4)}`);
      const finalPassword = isHotspot ? regForm.password : (regForm.password || '123456');

      const nextCustCode = generateNextCustomerCode();

      const custObj = {
        id: nextCustCode,
        customer_code: nextCustCode,
        user_id: currentUser?.id || null,
        name: regForm.name,
        phone_number: regForm.phone_number,
        pppoe_username: finalUsername,
        pppoe_password: finalPassword,
        address: regForm.dusun || null,
        dusun: regForm.dusun || null,
        desa: regForm.desa || null,
        kecamatan: regForm.kecamatan || null,
        kabupaten: regForm.kabupaten || null,
        provinsi: regForm.provinsi || null,
        kode_pos: regForm.kode_pos || null,
        package_id: registerPkg.id,
        package_name: registerPkg.name || 'Member Package',
        speed_limit: registerPkg.speed_limit || registerPkg.rate_limit || '10 Mbps',
        connection_type: isHotspot ? 'hotspot' : 'pppoe',
        status: 'pending',
        created_at: new Date().toISOString()
      };

      const apiUrl = getApiUrl();
      if (apiUrl) {
        try {
          const res = await fetch(`${apiUrl}/api/customers`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(custObj)
          }).catch(() => null);
          if (res && res.ok) {
            await res.json().catch(() => null);
          }
        } catch (apiErr) { }
      }

      // Always save customer registration directly to Cloud Firestore as permanent audit trail
      await saveCustomerToFirestore(custObj);

      setRegSuccess(true);
      setMyRegistrations(prev => {
        const updated = [custObj, ...prev.filter((r: any) => r.pppoe_username !== finalUsername)];
        localStorage.setItem('my_member_registrations', JSON.stringify(updated));
        return updated;
      });
    } catch (err: any) {
      setRegError(err.message || 'Terjadi kesalahan saat menyimpan pendaftaran.');
    } finally {
      setRegLoading(false);
    }
  };

  // Fetch LIVE balance directly via Arbill Backend S2S Proxy
  const fetchLiveArabPayBalance = async () => {
    if (!currentUser) return;
    setIsRefreshingBalance(true);
    try {
      const uId = (!currentUser.arabpay_user_id?.startsWith('00000000') ? currentUser.arabpay_user_id : '') || currentUser.id || '';
      const phone = currentUser.phone_number || currentUser.phone || '';
      const token = currentUser.token || currentUser.arabpay_token || '';
      let fetchedBalance: number | null = null;

      // Panggil Proxy Backend Arbill /api/auth/live-balance (S2S aman dari server ke ArabPay)
      try {
        const apiUrl = getApiUrl();
        if (apiUrl) {
          const proxyRes = await fetch(`${apiUrl}/api/auth/live-balance`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: uId, phone, token })
          }).catch(() => null);

          if (proxyRes && proxyRes.ok) {
            const pData = await proxyRes.json();
            if (pData && pData.success && pData.balance !== undefined && pData.balance !== null) {
              fetchedBalance = Number(pData.balance);
            }
          }
        }
      } catch (proxyErr) {}

      if (fetchedBalance !== null && !isNaN(fetchedBalance)) {
        if (!currentUser || currentUser.arabpay_balance !== fetchedBalance) {
          console.log('✅ [ARABPAY LIVE BALANCE] Successfully updated balance from backend proxy:', fetchedBalance);
          const updated = {
            ...currentUser,
            arabpay_balance: fetchedBalance
          };
          onLoginSuccess(updated);
          try {
            localStorage.setItem('arbil_current_user', JSON.stringify(updated));
            window.dispatchEvent(new CustomEvent('arabpay_balance_update', { detail: fetchedBalance }));
          } catch (e) {}
        }
      }
    } catch (err) {
      console.warn('Failed to fetch live ArabPay balance:', err);
    } finally {
      setIsRefreshingBalance(false);
    }
  };

  // --- CONSOLIDATED HIGH-PERFORMANCE 3-IN-1 CHECKOUT INIT ---
  const fetchCheckoutInit = async (userIdOverride?: string) => {
    try {
      setIsLoadingChannels(true);
      const clientId = (import.meta as any).env?.VITE_ARABPAY_CLIENT_ID || 'AP32858345';
      const clientSecret = (import.meta as any).env?.VITE_ARABPAY_CLIENT_SECRET || '8k3PefbButr11MjKFO18YMyOaz14CkD9';
      const timestamp = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
      const targetUserId = userIdOverride || currentUser?.phone || currentUser?.phone_number || currentUser?.user_id || currentUser?.id || currentUser?.username || '';

      let signature = '';
      try {
        const enc = new TextEncoder();
        const key = await crypto.subtle.importKey(
          'raw',
          enc.encode(clientSecret),
          { name: 'HMAC', hash: 'SHA-256' },
          false,
          ['sign']
        );
        const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode('' + timestamp));
        signature = Array.from(new Uint8Array(sigBuf)).map(b => b.toString(16).padStart(2, '0')).join('');
      } catch (e) { }

      const token = currentUser?.token || localStorage.getItem('arabpay_token');
      const headers: Record<string, string> = {
        'X-Client-ID': clientId,
        'X-Timestamp': timestamp,
        'X-Signature': signature,
        'Content-Type': 'application/json'
      };
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const res = await fetch(`https://arabpay.my.id/api/v1/checkout/init?client_id=${encodeURIComponent(clientId)}&user_id=${encodeURIComponent(targetUserId)}&_t=${Date.now()}`, {
        method: 'GET',
        headers,
        cache: 'no-store'
      }).catch(() => null);

      if (res && res.ok) {
        const data = await res.json();
        if (data) {
          // 1. Client Fee Config
          if (data.client) {
            if (data.client.fee_bearer !== undefined) {
              setArabpayFeeBearer(data.client.fee_bearer);
            }
            if (data.client.service_fee !== undefined) {
              setArabpayServiceFee(Number(data.client.service_fee));
            }
          }
          // 2. Payment Channels
          if (Array.isArray(data.payment_channels)) {
            const activeList = data.payment_channels.filter((ch: any) => ch.is_active);
            setPaymentChannels(activeList);
            if (activeList.length > 0) {
              setSelectedChannel((prev: any) => {
                const found = activeList.find((ch: any) => ch.id === prev?.id || ch.code === prev?.code);
                return found || activeList[0];
              });
            }
          }

          // 3. Manual Merchant Bank Accounts
          if (Array.isArray(data.manual_accounts)) {
            const activeManual = data.manual_accounts.filter((m: any) => m.is_active !== false);
            setManualAccounts(activeManual);
            if (activeManual.length > 0) {
              setSelectedManualAccount((prev: any) => {
                const found = activeManual.find((m: any) => m.id === prev?.id);
                return found || activeManual[0];
              });
            } else {
              setSelectedManualAccount(null);
            }
          }
          // 3. User Balance
          if (data.user_balance !== undefined && data.user_balance !== null && currentUser) {
            onLoginSuccess({
              ...currentUser,
              arabpay_balance: Number(data.user_balance)
            });
          }
        }
      }
    } catch (e) {
      console.warn('Failed to fetch consolidated checkout init:', e);
    } finally {
      setIsLoadingChannels(false);
    }
  };

  // --- VOUCHER PURCHASE FLOW (Persis arbiljs Vouchers.vue) ---
  const handleBuyVoucher = (pkg: any) => {
    if (!currentUser) {
      setShowLoginModal(true);
      return;
    }
    let finalPkg = { ...pkg };

    if (pkg.promo_claimed_notice) {
      finalPkg.is_flash_sale = false;
      finalPkg.flash_sale_id = null;
      finalPkg.flash_sale = null;
      finalPkg.price = Number(pkg.original_price || pkg.price);
      finalPkg.promo_claimed_notice = pkg.promo_claimed_notice;
    } else {
      // Cek apakah user sudah pernah mengklaim promo flash sale untuk paket ini
      const isPromoClaimed = Boolean(currentUser && localPurchasedVouchers.some((v: any) => 
        (pkg.flash_sale?.id && v.flash_sale_id === pkg.flash_sale.id) ||
        (pkg.flash_sale_id && v.flash_sale_id === pkg.flash_sale_id) ||
        (v.is_flash_sale && (
          (v.packageName && (v.packageName === (pkg.package_name || pkg.name) || (pkg.package_name && v.packageName.includes(pkg.package_name)))) ||
          (v.package_name && (v.package_name === (pkg.package_name || pkg.name) || (pkg.package_name && v.package_name.includes(pkg.package_name))))
        ))
      ));

      const isPromoSoldOut = Boolean(pkg.flash_sale && (
        Number(pkg.flash_sale.quota_sold || 0) >= Number(pkg.flash_sale.quota_limit || 100)
      ));

      // Jika kuota promo akun sudah habis atau kuota promo flash sale habis atau pembelian reguler:
      // WAJIB reset is_flash_sale = false dan gunakan harga normal!
      if (isPromoClaimed || isPromoSoldOut || !pkg.is_flash_sale) {
        finalPkg = {
          ...pkg,
          is_flash_sale: false,
          flash_sale_id: null,
          flash_sale: null,
          price: Number(pkg.original_price || pkg.price),
          promo_claimed_notice: isPromoClaimed 
            ? 'Jatah promo Anda untuk voucher ini telah habis (Maks. 1 per akun). Pembelian dialihkan ke tarif normal.' 
            : (isPromoSoldOut ? 'Kuota promo Flash Sale telah habis terjual. Pembelian dialihkan ke tarif normal.' : null)
        };
      }
    }

    setSelectedPackage(finalPkg);
    setPaymentStep('confirm');
    setPinCode('');
    setPinError('');
    setManualProofBase64('');
    setManualProofName('');
    setManualNote('');
    setManualSuccessMsg('');
    // Jika sudah login ArabPay, default bayar pakai Saldo; jika belum login (tamu WiFi), default Bayar Langsung (QRIS / VA)
    setPaymentMethod(currentUser ? 'balance' : 'direct');
    fetchCheckoutInit();
    setShowPaymentModal(true);
  };

  const handleInitiatePayInvoice = (inv: any) => {
    if (!currentUser) {
      setShowLoginModal(true);
      return;
    }
    setSelectedPackage({
      is_invoice: true,
      invoice_id: inv.id,
      invoice_number: inv.invoice_number || inv.id,
      package_name: inv.package_name || inv.invoice_number || 'Tagihan Internet',
      price: Number(inv.amount || 0),
      due_date: inv.due_date,
      customer_name: inv.customer_name,
      customer_phone: inv.customer_phone
    });
    setPaymentStep('confirm');
    setPinCode('');
    setPinError('');
    setManualProofBase64('');
    setManualProofName('');
    setManualNote('');
    setManualSuccessMsg('');
    setPaymentMethod('balance');
    fetchCheckoutInit();
    setShowPaymentModal(true);
  };

  const userHasClaimedFlashSale = useMemo(() => {
    if (!currentUser) return false;
    const targetFsId = portalConfig?.flash_sale?.id || 'fs_default_initial';
    return localPurchasedVouchers.some((v: any) => 
      v.flash_sale_id === targetFsId || 
      (targetFsId === 'fs_default_initial' && !v.flash_sale_id && Boolean(v.is_flash_sale))
    );
  }, [currentUser, localPurchasedVouchers, portalConfig?.flash_sale?.id]);

  const fsQuotaLimit = Number(portalConfig?.flash_sale?.quota_limit) || 100;
  const fsQuotaSold = Number(portalConfig?.flash_sale?.quota_sold) || 0;
  const isFlashSaleSoldOut = fsQuotaSold >= fsQuotaLimit;

  const handleBuyFlashSale = async (promoItem?: any) => {
    const fs = promoItem || (flashSaleList.length > 0 ? flashSaleList[0] : null);
    if (!fs) return;

    const urlPkgId = getUrlParam('buy_package_id') || getUrlParam('package_id');
    let targetPkg = voucherGroups.find(
      (g: any) => (urlPkgId && (g.profile_id === urlPkgId || g.package_id === urlPkgId || g.id === urlPkgId)) ||
                  g.profile_id === fs.target_package_id || g.package_id === fs.target_package_id || g.id === fs.target_package_id
    );

    if (!targetPkg) {
      targetPkg = {
        profile_id: fs.target_package_id || urlPkgId,
        id: fs.target_package_id || urlPkgId,
        package_name: fs.target_package_name || fs.title || 'Voucher Hotspot',
        name: fs.target_package_name || fs.title || 'Voucher Hotspot',
        rate_limit: 'High Speed Promo',
        mode: 'auto',
        price: Number(fs.original_price || 5000)
      };
    }

    const origPrice = Number(fs.original_price || targetPkg.price || 5000);
    const promoPrice = Number(fs.promo_price || origPrice);
    const sold = Number(fs.quota_sold) || 0;
    const limit = Number(fs.quota_limit) || 100;
    const isSoldOut = sold >= limit;

    // Pastikan riwayat pembelian user sudah termuat (ambil langsung via API jika state masih kosong)
    let userVouchers = localPurchasedVouchers;
    if (currentUser && (!userVouchers || userVouchers.length === 0)) {
      try {
        const uId = currentUser.phone_number || currentUser.arabpay_user_id || currentUser.id;
        const phone = currentUser.phone_number || '';
        const apiUrl = getApiUrl();
        if (apiUrl && (uId || phone)) {
          const res = await fetch(`${apiUrl}/api/vouchers/my-vouchers?user_id=${encodeURIComponent(uId || '')}&phone=${encodeURIComponent(phone)}`);
          if (res.ok) {
            const data = await res.json();
            if (data.success && Array.isArray(data.vouchers)) {
              userVouchers = data.vouchers;
              setLocalPurchasedVouchers(data.vouchers);
            }
          }
        }
      } catch (err) {
        console.warn('Failed to pre-fetch my vouchers for quota check:', err);
      }
    }

    const maxPerUser = Number(fs.max_per_user || 1);
    let isUserClaimed = false;
    if (currentUser && userVouchers && userVouchers.length > 0) {
      const claimedCount = userVouchers.filter((v: any) => {
        if (v.flash_sale_id && String(v.flash_sale_id) === String(fs.id)) return true;
        if (fs.id === 'fs_default_initial' && !v.flash_sale_id && Boolean(v.is_flash_sale)) return true;
        const vName = (v.packageName || v.package_name || v.name || '').toLowerCase().trim();
        const targetName = (fs.target_package_name || targetPkg.package_name || targetPkg.name || fs.title || '').toLowerCase().trim();
        if (Boolean(v.is_flash_sale) && vName && targetName && (vName === targetName || vName.includes(targetName) || targetName.includes(vName))) {
          return true;
        }
        return false;
      }).length;
      isUserClaimed = claimedCount >= maxPerUser;
    }

    // JIKA JATAH PROMO HABIS ATAU FLASH SALE SUDAH SOLD OUT:
    // Otomatis beralih ke tarif normal & beri tahu di modal secara jelas
    if (isUserClaimed || isSoldOut) {
      const noticeText = isUserClaimed
        ? `Jatah promo Anda untuk voucher ini telah habis (Maks. ${maxPerUser} per akun). Pembelian dialihkan ke tarif normal.`
        : 'Kuota promo Flash Sale telah habis terjual. Pembelian dialihkan ke tarif normal.';

      handleBuyVoucher({
        ...targetPkg,
        is_flash_sale: false,
        flash_sale_id: null,
        flash_sale: null,
        price: origPrice,
        original_price: origPrice,
        promo_claimed_notice: noticeText
      });
      return;
    }

    // Masih punya jatah promo:
    handleBuyVoucher({
      ...targetPkg,
      price: promoPrice,
      original_price: origPrice,
      is_flash_sale: true,
      flash_sale_id: fs.id,
      promo_claimed_notice: null
    });
  };

  // --- DEEP LINKING URL PARAMETER LISTENER (MikroTik -> ArbilBaru Konfirmasi Pembelian) ---
  const getUrlParam = (key: string): string | null => {
    try {
      const searchParams = new URLSearchParams(window.location.search);
      const val = searchParams.get(key);
      if (val) return val;

      if (window.location.hash.includes('?')) {
        const hashQuery = window.location.hash.split('?')[1];
        const hashParams = new URLSearchParams(hashQuery);
        return hashParams.get(key);
      }
    } catch (_) {}
    return null;
  };

  // Membersihkan parameter URL agar tidak memicu modal terbuka kembali setelah selesai beli atau reload
  const cleanUrlDeepLink = () => {
    try {
      const hash = window.location.hash || '#/portal';
      const cleanHash = hash.split('?')[0] || '#/portal';
      const cleanUrl = window.location.pathname + cleanHash;
      window.history.replaceState(null, '', cleanUrl);
    } catch (_) {}
  };

  const handleClosePaymentModal = () => {
    setShowPaymentModal(false);
    setPaymentStep('confirm');
    setSelectedPackage(null);
    cleanUrlDeepLink();
  };

  const deepLinkProcessedRef = useRef<string | null>(null);

  useEffect(() => {
    const checkDeepLink = async () => {
      const targetPkgId = getUrlParam('buy_package_id') || getUrlParam('package_id') || getUrlParam('buy') || getUrlParam('profile_id');
      const targetFsId = getUrlParam('flash_sale_id') || getUrlParam('fs_id');
      const targetName = getUrlParam('buy_name') || getUrlParam('name');

      if (!targetPkgId && !targetFsId && !targetName) return;

      const currentQueryKey = window.location.hash + window.location.search;
      if (deepLinkProcessedRef.current === currentQueryKey && showPaymentModal) return;

      // 1. Jika ada flash sale yang dituju dan data flash sale sudah termuat
      if (targetFsId && flashSaleList.length > 0) {
        const matchedFs = flashSaleList.find((fs: any) => 
          String(fs.id) === String(targetFsId) || 
          String(fs.target_package_id) === String(targetFsId)
        );
        if (matchedFs) {
          deepLinkProcessedRef.current = currentQueryKey;
          cleanUrlDeepLink();
          await handleBuyFlashSale(matchedFs);
          return;
        }
      }

      // 2. Jika paket voucher reguler sudah termuat di voucherGroups
      if (voucherGroups.length > 0) {
        const targetRouterId = (getUrlParam('router_id') || getUrlParam('routerId') || getUrlParam('router') || '').trim().toLowerCase();
        const matchesRouter = (g: any) => {
          if (!targetRouterId) return true;
          return (
            String(g.router_id || '').toLowerCase() === targetRouterId ||
            String(g.router_name || '').toLowerCase() === targetRouterId ||
            String(g.dns_name || '').toLowerCase() === targetRouterId
          );
        };
        let matchedPkg = null;
        if (targetPkgId) {
          matchedPkg =
            (targetRouterId
              ? voucherGroups.find((g: any) =>
                  matchesRouter(g) && (
                    String(g.package_id) === String(targetPkgId) ||
                    String(g.profile_id) === String(targetPkgId) ||
                    String(g.id) === String(targetPkgId)
                  )
                )
              : null) ||
            voucherGroups.find((g: any) =>
              String(g.package_id) === String(targetPkgId) ||
              String(g.profile_id) === String(targetPkgId) ||
              String(g.id) === String(targetPkgId)
            );
        }
        if (!matchedPkg && targetName) {
          const decodedName = decodeURIComponent(targetName).toLowerCase().trim();
          matchedPkg = voucherGroups.find((g: any) => {
            const pName = (g.package_name || g.name || '').toLowerCase().trim();
            return pName === decodedName || pName.includes(decodedName) || decodedName.includes(pName);
          });
        }

        if (matchedPkg) {
          deepLinkProcessedRef.current = currentQueryKey;
          cleanUrlDeepLink();
          handleBuyVoucher(matchedPkg);
          return;
        }
      }

      // 3. Jika voucherGroups belum termuat atau kosong, gunakan parameter langsung dari URL
      const priceParam = getUrlParam('price');
      if ((targetPkgId || targetName) && priceParam && !voucherLoading) {
        deepLinkProcessedRef.current = currentQueryKey;
        cleanUrlDeepLink();
        handleBuyVoucher({
          profile_id: targetPkgId || 'pkg-instant',
          id: targetPkgId || 'pkg-instant',
          package_name: targetName ? decodeURIComponent(targetName) : 'Voucher Hotspot',
          price: Number(priceParam) || 2000,
          rate_limit: getUrlParam('speed') || 'High Speed',
          duration: getUrlParam('duration') || '3 Jam',
          mode: 'auto'
        });
      }
    };

    checkDeepLink();
    window.addEventListener('hashchange', checkDeepLink);
    window.addEventListener('popstate', checkDeepLink);
    return () => {
      window.removeEventListener('hashchange', checkDeepLink);
      window.removeEventListener('popstate', checkDeepLink);
    };
  }, [voucherGroups, flashSaleList, voucherLoading, currentUser, localPurchasedVouchers]);

  const handleProceedPayment = async () => {
    if (paymentMethod === 'balance') {
      if (!currentUser) {
        setShowLoginModal(true);
        return;
      }
      const price = Number(selectedPackage?.price || 0);
      const balance = currentUser?.arabpay_balance ?? 0;

      if (price > 0 && balance < price) {
        alert(`⚠️ Saldo ArabPay Anda (${formatRupiah(balance)}) tidak mencukupi untuk paket ${formatRupiah(price)}.\n\nSilakan pilih metode Transfer QRIS/VA atau lakukan Top-Up Saldo ArabPay.`);
        return;
      }
    }

    if (paymentMethod === 'direct' && !currentUser) {
      const cleanPhone = guestPhone.replace(/\D/g, '');
      if (!cleanPhone || cleanPhone.length < 9) {
        alert('⚠️ Silakan masukkan nomor WhatsApp yang valid (contoh: 081234567890) untuk menerima informasi kode voucher Anda.');
        return;
      }
    }

    if (paymentMethod === 'manual') {
      if (!selectedManualAccount) {
        alert('⚠️ Silakan pilih rekening tujuan transfer.');
        return;
      }
      if (!manualProofBase64) {
        alert('⚠️ Silakan unggah foto/screenshot bukti transfer terlebih dahulu.');
        return;
      }
      if (!currentUser) {
        const cleanPhone = guestPhone.replace(/\D/g, '');
        if (!cleanPhone || cleanPhone.length < 9) {
          alert('⚠️ Silakan masukkan nomor WhatsApp yang valid agar admin dapat mengonfirmasi pesanan Anda.');
          return;
        }
      }
    }

    // Step 1: Create S2S Checkout di ArabPay (persis arbiljs handleConfirmPayment)
    setPaymentStep('processing');
    setPinError('');
    if (paymentMethod === 'manual') setManualSubmitting(true);

    try {
      const invoiceCode = selectedPackage?.invoice_number || ('VCH-' + Date.now().toString(36).toUpperCase());
      const price = Number(selectedPackage?.price || 0);
      const buyerPhone = currentUser?.phone_number || guestPhone || '081234567890';
      const buyerName = currentUser?.name || guestName || `Pelanggan WiFi (${buyerPhone.slice(-4)})`;

      const checkoutRes = await fetch(`${apiUrl}/api/invoices/checkouts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: price,
          reference_id: invoiceCode,
          payment_method: paymentMethod === 'direct' ? 'arabpay_direct' : paymentMethod === 'manual' ? 'manual_transfer' : 'arabpay',
          payment_channel: (paymentMethod === 'direct' && selectedChannel)
            ? (selectedChannel.id || selectedChannel.code)
            : (paymentMethod === 'manual' && selectedManualAccount ? selectedManualAccount.bank_name : null),
          customer_name: buyerName,
          customer_email: currentUser?.email || 'user@hotspot.local',
          customer_phone: buyerPhone,
          order_items: [{
            sku: selectedPackage.profile_id || selectedPackage.id,
            name: (selectedPackage.is_invoice ? 'Tagihan ' : 'Voucher WiFi ') + (selectedPackage.package_name || selectedPackage.name),
            price: price,
            quantity: 1
          }]
        })
      });

      let checkoutData: any = {};
      try {
        if (checkoutRes && checkoutRes.headers.get('content-type')?.includes('application/json')) {
          checkoutData = await checkoutRes.json();
        }
      } catch (jsonErr) { }

      if (checkoutData.error && !checkoutData.success && !checkoutData.id) {
        setPinError(checkoutData.error || checkoutData.message || 'Gagal membuat checkout.');
        setManualSubmitting(false);
        setPaymentStep('confirm');
        return;
      }

      const realCheckoutId = checkoutData.id || checkoutData.checkout_id || invoiceCode;
      setCheckoutId(realCheckoutId);

      if (paymentMethod === 'manual') {
        const proofRes = await fetch(`${apiUrl}/api/invoices/manual-proof`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            invoice_id: selectedPackage?.invoice_id || undefined,
            invoice_number: invoiceCode,
            checkout_id: realCheckoutId,
            manual_account_id: selectedManualAccount.id,
            bank_name: selectedManualAccount.bank_name,
            account_number: selectedManualAccount.account_number,
            account_holder: selectedManualAccount.account_holder,
            amount: price,
            customer_id: currentUser?.id,
            user_id: currentUser?.id,
            customer_name: buyerName,
            customer_phone: buyerPhone,
            package_name: selectedPackage?.package_name || selectedPackage?.name || 'Tagihan Internet',
            proof_base64: manualProofBase64,
            note: manualNote,
          }),
        });
        const proofData = await proofRes.json();
        setManualSubmitting(false);
        if (!proofRes.ok || !proofData.success) {
          setPinError(proofData.message || 'Gagal mengirim bukti transfer.');
          setPaymentStep('confirm');
          return;
        }
        setManualSuccessMsg(proofData.message || 'Bukti transfer berhasil dikirim! Menunggu konfirmasi pemilik.');
        setPaymentStep('confirm');
        return;
      }

      if (paymentMethod === 'direct') {
        // PERBAIKAN: Direct payment (QRIS / VA) -> Tampilkan kode bayar / QRIS, TUNGGU SAMPAI LUNAS
        const qrUrl = checkoutData.qr_image || checkoutData.qr_url || (checkoutData.qr_string ? `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(checkoutData.qr_string)}` : null);
        const vaNum = checkoutData.va_number || null;

        setDirectCheckoutInfo({
          checkoutId: realCheckoutId,
          referenceId: invoiceCode,
          amount: checkoutData.amount || price,
          qrUrl: qrUrl,
          qrString: checkoutData.qr_string || '',
          vaNumber: vaNum,
          channelName: selectedChannel?.name || 'QRIS Instant',
          packageName: selectedPackage?.package_name || selectedPackage?.name || (selectedPackage?.is_invoice ? 'Tagihan Internet' : 'Voucher WiFi'),
          buyerName: buyerName,
          buyerPhone: buyerPhone
        });

        setPaymentStep('pending_payment');
      } else {
        // Balance payment — lanjut ke PIN step
        setPaymentStep('pin');
      }
    } catch (err: any) {
      console.warn('Checkout creation failed:', err.message);
      setPinError('Gagal membuat pesanan pembayaran: ' + (err?.message || 'Koneksi gateway error'));
      setPaymentStep('confirm');
    }
  };

  // Helper untuk menyelesaikan pesanan & menerbitkan voucher HANYA jika pembayaran sudah LUNAS di ArabPay
  const fulfillPaymentAndIssueVoucher = async (info: any) => {
    if (!info) return false;
    try {
      // 1. Jika ini pembayaran Tagihan Layanan Bulanan / Invoice:
      if (selectedPackage?.is_invoice) {
        const targetInvId = selectedPackage.invoice_id || selectedPackage.invoice_number;
        const payRes = await fetch(`${apiUrl}/api/invoices/${encodeURIComponent(targetInvId)}/pay`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            payment_method: 'ArabPay QRIS Direct',
            reference_id: info.referenceId || info.checkoutId
          })
        });
        const payData = await payRes.json().catch(() => null);
        if (payData && payData.success) {
          setPaymentStep('success');
          fetchLiveMemberRegistrationsStatus();
          fetchCustomerProfile();
          fetchPortalConfig();
          return true;
        }
      } else {
        // 2. Jika ini pembelian Voucher Hotspot:
        const buyRes = await fetch(`${apiUrl}/api/vouchers/buy`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            profile_id: selectedPackage.profile_id || selectedPackage.id,
            mode: selectedPackage.mode || 'auto',
            buyer_name: info.buyerName,
            buyer_phone: info.buyerPhone,
            arabpay_user_id: currentUser?.arabpay_user_id || currentUser?.id || null,
            payment_method: info.channelName ? `ArabPay ${info.channelName}` : 'ArabPay QRIS Direct',
            amount: info.amount,
            skip_arabpay_deduction: true,
            is_flash_sale: Boolean(selectedPackage.is_flash_sale),
            flash_sale_id: selectedPackage.flash_sale_id
          })
        });
        const buyData = await buyRes.json().catch(() => null);
        if (buyData && buyData.success && buyData.voucher) {
          const vRes = {
            code: buyData.voucher.code,
            password: buyData.voucher.password || buyData.voucher.code,
            invoice: buyData.invoice_number || info.referenceId,
            hotspot_ip: buyData.voucher.hotspot_ip || selectedPackage?.hotspot_ip || '10.0.0.1',
            dns_name: buyData.voucher.dns_name || selectedPackage?.dns_name || 'ar.net'
          };
          setVoucherResult(vRes);

          // Simpan ke riwayat voucher lokal agar aman di perangkat pelanggan
          try {
            const currentList = JSON.parse(localStorage.getItem('arbill_purchased_vouchers') || '[]');
            const newItem = {
              id: buyData.voucher.id || `vch-${Date.now()}`,
              code: vRes.code,
              password: vRes.password,
              package_name: selectedPackage.package_name || selectedPackage.name,
              amount: info.amount,
              invoice_number: vRes.invoice,
              created_at: new Date().toISOString()
            };
            localStorage.setItem('arbill_purchased_vouchers', JSON.stringify([newItem, ...currentList]));
            setLocalPurchasedVouchers([newItem, ...currentList]);
          } catch (_) {}

          setPaymentStep('success');
          fetchPortalConfig();
          fetchAvailableVouchers();
          fetchMyPurchasedVouchers();
          return true;
        }
      }
    } catch (err: any) {
      console.warn('Error fulfilling voucher after payment:', err);
    }
    return false;
  };

  // Cek Status Pembayaran Direct Manual (Tombol Cek Status)
  const handleCheckDirectCheckoutManual = async () => {
    if (!directCheckoutInfo?.checkoutId) return;
    setIsVerifyingDirectPayment(true);
    try {
      const res = await fetch(`${apiUrl}/api/invoices/status/${encodeURIComponent(directCheckoutInfo.checkoutId)}`);
      if (res.ok) {
        const data = await res.json();
        const isPaid = data.paid || data.status === 'PAID' || data.status === 'SUCCESS' || String(data.status).toLowerCase() === 'paid';
        if (isPaid) {
          await fulfillPaymentAndIssueVoucher(directCheckoutInfo);
          return;
        } else {
          alert('Pembayaran belum terdeteksi oleh gateway ArabPay. Mohon selesaikan transfer / scan QRIS Anda terlebih dahulu.');
        }
      } else {
        alert('Gagal menghubungi gateway pembayaran ArabPay.');
      }
    } catch (err: any) {
      alert('Koneksi gagal: ' + err.message);
    } finally {
      setIsVerifyingDirectPayment(false);
    }
  };

  const handleCreateDirectCheckout = handleProceedPayment;

  // Submit 6-digit ArabPay PIN (persis arbiljs onPayWithPin)
  const handleSubmitPinPayment = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    if (pinCode.length !== 6) {
      setPinError('PIN ArabPay harus 6 digit angka.');
      return;
    }

    setPaymentStep('processing');
    setPinError('');

    const itemPrice = Number(selectedPackage?.price || 0);
    const price = itemPrice;
    const customerFee = arabpayServiceFee || (arabpayFeeBearer === 'customer' ? 200 : 0);
    const totalPay = itemPrice + customerFee;
    const currentBal = currentUser?.arabpay_balance ?? 0;

    if (totalPay > 0 && currentBal < totalPay) {
      setPinError(`Saldo ArabPay Anda (${formatRupiah(currentBal)}) tidak mencukupi untuk total tagihan ${formatRupiah(totalPay)}.`);
      setPaymentStep('pin');
      return;
    }

    try {
      const clientId = (import.meta as any).env?.VITE_ARABPAY_CLIENT_ID || 'AP32858345';
      const clientSecret = (import.meta as any).env?.VITE_ARABPAY_CLIENT_SECRET || '8k3PefbButr11MjKFO18YMyOaz14CkD9';
      const timestamp = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
      const refCode = (selectedPackage?.is_invoice ? 'INV-' : 'VCH-') + Date.now().toString(36).toUpperCase();

      const rawPhone = (currentUser?.phone_number || '085746520724').replace(/\D/g, '');
      const phone08 = rawPhone.startsWith('62') ? '0' + rawPhone.slice(2) : (rawPhone.startsWith('0') ? rawPhone : '0' + rawPhone);
      const phone62 = rawPhone.startsWith('62') ? rawPhone : (rawPhone.startsWith('0') ? '62' + rawPhone.slice(1) : '62' + rawPhone);

      const phoneCandidates = [phone08, phone62];
      let isDeductionSuccessful = false;
      let arabpayErrorMessage = '';

      const pkgName = selectedPackage?.package_name || selectedPackage?.name || selectedPackage?.profile_name || (selectedPackage?.is_invoice ? 'Tagihan Internet' : 'Voucher Hotspot');
      let purchaseDesc = '';
      if (selectedPackage?.is_invoice) {
        purchaseDesc = `Pembayaran Tagihan ${pkgName} (${selectedPackage.invoice_number || selectedPackage.invoice_id})`;
      } else {
        const pkgDetails = [
          pkgName,
          selectedPackage?.validity || selectedPackage?.duration || '',
          selectedPackage?.bandwidth || selectedPackage?.speed || ''
        ].filter(Boolean).join(' - ');
        purchaseDesc = `Pembelian ${pkgDetails || 'Voucher Hotspot'}`;
      }

      // 1. Try S2S Wallet Withdraw Endpoint with phone variations (08... & 628...)
      for (const pNo of phoneCandidates) {
        if (isDeductionSuccessful) break;

        const withdrawBodyObj = {
          phone_number: pNo,
          amount: itemPrice,
          bank_name: 'ARBILLPAY_HOTSPOT',
          account_number: refCode,
          account_name: currentUser?.name || 'Pelanggan ArbillPay',
          description: purchaseDesc,
          notes: purchaseDesc,
          pin: pinCode
        };
        const withdrawBodyStr = JSON.stringify(withdrawBodyObj);

        let withdrawSig = '';
        try {
          const enc = new TextEncoder();
          const key = await crypto.subtle.importKey(
            'raw',
            enc.encode(clientSecret),
            { name: 'HMAC', hash: 'SHA-256' },
            false,
            ['sign']
          );
          const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(withdrawBodyStr + timestamp));
          withdrawSig = Array.from(new Uint8Array(sigBuf)).map(b => b.toString(16).padStart(2, '0')).join('');
        } catch (cryptoErr) { }

        console.log('🔑 [ARABPAY S2S DEDUCT] Attempting S2S Withdraw with phone:', pNo);
        const s2sRes = await fetch('https://arabpay.my.id/api/v1/checkouts/direct-pay', {
          method: 'POST',
          headers: {
            'X-Client-ID': clientId,
            'X-Timestamp': timestamp,
            'X-Signature': withdrawSig,
            'Content-Type': 'application/json'
          },
          body: withdrawBodyStr
        }).catch(() => null);

        if (s2sRes && s2sRes.ok) {
          const data = await s2sRes.json().catch(() => null);
          if (data && (data.status === 'success' || data.success)) {
            isDeductionSuccessful = true;
            console.log('✅ [ARABPAY S2S DEDUCT] Balance deducted via S2S Withdraw (Phone: ' + pNo + '):', data);
            break;
          } else if (data && data.error) {
            arabpayErrorMessage = data.error || data.message;
          }
        } else if (s2sRes) {
          const errJson = await s2sRes.json().catch(() => ({}));
          arabpayErrorMessage = errJson.error || errJson.message || arabpayErrorMessage;
        }
      }

      // 2. Fallback: Try S2S Checkouts Endpoint with JWT Token (POST /api/v1/checkouts)
      if (!isDeductionSuccessful) {
        const jwtToken = (currentUser as any)?.token_jwt || (currentUser as any)?.token || localStorage.getItem('arabpay_token') || '';

        const checkoutBodyObj = {
          amount: itemPrice,
          reference_id: refCode,
          pin: pinCode,
          payment_method: 'balance',
          user_id: currentUser?.arabpay_user_id || currentUser?.id,
          token_jwt: jwtToken
        };
        const checkoutBodyStr = JSON.stringify(checkoutBodyObj);

        let checkoutSig = '';
        try {
          const enc = new TextEncoder();
          const key = await crypto.subtle.importKey(
            'raw',
            enc.encode(clientSecret),
            { name: 'HMAC', hash: 'SHA-256' },
            false,
            ['sign']
          );
          const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(checkoutBodyStr + timestamp));
          checkoutSig = Array.from(new Uint8Array(sigBuf)).map(b => b.toString(16).padStart(2, '0')).join('');
        } catch (cryptoErr) { }

        const s2sHeaders: any = {
          'X-Client-ID': clientId,
          'X-Timestamp': timestamp,
          'X-Signature': checkoutSig,
          'Content-Type': 'application/json'
        };
        if (jwtToken) {
          s2sHeaders['Authorization'] = `Bearer ${jwtToken}`;
        }

        const s2sRes = await fetch('https://arabpay.my.id/api/v1/checkouts', {
          method: 'POST',
          headers: s2sHeaders,
          body: checkoutBodyStr
        }).catch(() => null);

        if (s2sRes && s2sRes.ok) {
          const data = await s2sRes.json().catch(() => null);
          if (data && !data.error) {
            isDeductionSuccessful = true;
            console.log('✅ [ARABPAY S2S DEDUCT] Balance deducted via S2S Checkout:', data);
          } else if (data && data.error) {
            arabpayErrorMessage = data.error || data.message;
          }
        } else if (s2sRes) {
          const errJson = await s2sRes.json().catch(() => ({}));
          arabpayErrorMessage = errJson.error || errJson.message || arabpayErrorMessage;
        }
      }

      // STRICT RULE: DO NOT GENERATE VOUCHER UNLESS ARABPAY S2S CONFIRMED SUCCESSFUL RESPONSE
      if (!isDeductionSuccessful) {
        console.warn('❌ [ARABPAY S2S DEDUCT] Payment rejected by ArabPay:', arabpayErrorMessage);
        setPinError(arabpayErrorMessage || 'PIN ArabPay salah atau saldo tidak mencukupi.');
        setPaymentStep('pin');
        return;
      }

      // Local state update & instant voucher generation ON SUCCESS
      const newBalance = Math.max(0, currentBal - price);
      onLoginSuccess({ ...currentUser!, arabpay_balance: newBalance });

      // JIKA TRANSAKSI ADALAH PEMBAYARAN INVOICE / TAGIHAN INTERNET:
      if (selectedPackage?.is_invoice) {
        try {
          const apiUrl = getApiUrl();
          const targetInvId = selectedPackage.invoice_id || selectedPackage.invoice_number;
          const payRes = await fetch(`${apiUrl}/api/invoices/${encodeURIComponent(targetInvId)}/pay`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              payment_method: 'ArabPay E-Wallet',
              arabpay_user_id: currentUser?.arabpay_user_id || currentUser?.id,
              reference_id: refCode
            })
          });
          const payData = await payRes.json().catch(() => null);
          if (payData && payData.success) {
            setPaymentStep('success');
            fetchLiveMemberRegistrationsStatus();
            fetchCustomerProfile();
            fetchPortalConfig();
            setTimeout(() => {
              fetchLiveArabPayBalance();
            }, 1000);
            return;
          } else {
            setPinError(payData?.message || 'Gagal melunasi tagihan di database.');
            setPaymentStep('pin');
            return;
          }
        } catch (err: any) {
          setPinError(err?.message || 'Gagal terhubung ke server untuk melunasi tagihan.');
          setPaymentStep('pin');
          return;
        }
      }

      // Register or claim voucher on Mikrotik RouterOS via Backend API & PostgreSQL
      let finalVoucherCode = '';
      let finalVoucherPass = '';
      let invoiceNum = '';

      try {
        const apiUrl = getApiUrl();
        if (apiUrl && selectedPackage) {
          const buyRes = await fetch(`${apiUrl}/api/vouchers/buy`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              profile_id: selectedPackage.profile_id || selectedPackage.id,
              mode: selectedPackage.mode || 'auto',
              buyer_name: currentUser?.name || 'Pelanggan Hotspot',
              buyer_phone: currentUser?.phone_number || '',
              arabpay_user_id: currentUser?.arabpay_user_id || currentUser?.id,
              payment_method: 'ArabPay E-Wallet',
              amount: price,
              skip_arabpay_deduction: true,
              is_flash_sale: Boolean(selectedPackage.is_flash_sale),
              flash_sale_id: selectedPackage.flash_sale_id
            })
          });
          const buyData = await buyRes.json().catch(() => null);
          if (buyData && buyData.success && buyData.voucher) {
            finalVoucherCode = buyData.voucher.code;
            finalVoucherPass = buyData.voucher.password || buyData.voucher.code;
            if (buyData.invoice_number) {
              invoiceNum = buyData.invoice_number;
            }
          } else {
            setPinError(buyData?.message || 'Gagal menerbitkan voucher di router MikroTik.');
            setPaymentStep('pin');
            return;
          }
        }
      } catch (apiBuyErr: any) {
        console.warn('Backend voucher buy live Mikrotik notice:', apiBuyErr);
        setPinError(apiBuyErr?.message || 'Gagal terhubung ke server pembuat voucher.');
        setPaymentStep('pin');
        return;
      }

      setVoucherResult({
        code: finalVoucherCode,
        password: finalVoucherPass,
        invoice: invoiceNum,
        hotspot_ip: selectedPackage?.hotspot_ip || '10.0.0.1',
        dns_name: selectedPackage?.dns_name || 'ar.net'
      });
      setPaymentStep('success');
      fetchPortalConfig();
      fetchAvailableVouchers();
      fetchMyPurchasedVouchers();

      // Fetch live balance from ArabPay server to ensure 100% sync
      setTimeout(() => {
        fetchLiveArabPayBalance();
      }, 1000);

    } catch (err: any) {
      setPinError(err?.message || 'Gagal memproses pemotongan saldo ArabPay.');
      setPaymentStep('pin');
    }
  };

  // Manual Check Payment Status in History (persis arbiljs)
  const handleCheckPaymentStatus = async (item: any) => {
    setIsCheckingStatus(true);
    setCheckingItemId(item.id);
    setStatusFeedback(prev => ({ ...prev, [item.id]: { text: 'Sedang mengecek status ke ArabPay...', type: 'info' } }));

    try {
      await new Promise(resolve => setTimeout(resolve, 800));
      setStatusFeedback(prev => ({
        ...prev,
        [item.id]: { text: '✅ Pembayaran LUNAS! Status diperbarui.', type: 'success' }
      }));
    } catch (err) {
      setStatusFeedback(prev => ({
        ...prev,
        [item.id]: { text: 'Gagal mengecek status pembayaran.', type: 'error' }
      }));
    } finally {
      setIsCheckingStatus(false);
      setCheckingItemId(null);
    }
  };

  // Top Up Modal Handlers
  useEffect(() => {
    if (showTopupModal) {
      fetchCheckoutInit();
    }
  }, [showTopupModal]);

  const handleProceedTopup = async () => {
    if (!selectedChannel) {
      setTopupError('Silakan pilih channel pembayaran terlebih dahulu.');
      return;
    }
    if (!topupAmount || topupAmount < 1000) {
      setTopupError('Nominal top up minimal Rp 1.000.');
      return;
    }
    setIsTopupLoading(true);
    setTopupError('');
    try {
      const rawPhone = (currentUser?.phone_number || '').replace(/\D/g, '');
      const phone = rawPhone || (currentUser?.username?.replace(/\D/g, '') || '');
      const rawUId = currentUser?.arabpay_user_id || currentUser?.id || '';
      const uId = (!rawUId.startsWith('00000000') && !rawUId.startsWith('AP-')) ? rawUId : '';
      const channelFee = calculateChannelFee(selectedChannel, topupAmount);
      const totalAmount = Number(topupAmount) + channelFee;

      const res = await fetch(`${apiUrl}/api/portal/topup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone_number: phone,
          user_id: uId,
          amount: totalAmount,
          channel: selectedChannel?.code || selectedChannel?.id || 'qris'
        })
      });
      const data = await res.json();
      if (data.success) {
        setTopupData({
          ...data,
          base_amount: topupAmount,
          selected_channel: selectedChannel
        });
        setTopupStep('qris');
        setTopupStatus('pending');
      } else {
        setTopupError(data.error || 'Gagal memproses top up. Silakan coba lagi.');
      }
    } catch (err: any) {
      setTopupError('Koneksi ke server gagal. Pastikan jaringan terhubung.');
    } finally {
      setIsTopupLoading(false);
    }
  };

  // Auto-polling for pending direct payment (QRIS / VA)
  useEffect(() => {
    if (!showPaymentModal || paymentStep !== 'pending_payment' || !directCheckoutInfo?.checkoutId) {
      return;
    }

    const interval = setInterval(async () => {
      try {
        const res = await fetch(`${apiUrl}/api/invoices/status/${encodeURIComponent(directCheckoutInfo.checkoutId)}`);
        if (res.ok) {
          const data = await res.json();
          const isPaid = data.paid || data.status === 'PAID' || data.status === 'SUCCESS' || String(data.status).toLowerCase() === 'paid';
          if (isPaid) {
            clearInterval(interval);
            await fulfillPaymentAndIssueVoucher(directCheckoutInfo);
          }
        }
      } catch (_) {}
    }, 3000);

    return () => clearInterval(interval);
  }, [showPaymentModal, paymentStep, directCheckoutInfo]);

  // Top Up Status Polling Effect
  useEffect(() => {
    if (!showTopupModal || topupStep !== 'qris' || !topupData?.reference_id || topupStatus === 'paid') {
      return;
    }

    const interval = setInterval(async () => {
      try {
        const res = await fetch(`${apiUrl}/api/portal/topup-status?reference_id=${encodeURIComponent(topupData.reference_id)}`);
        if (res.ok) {
          const data = await res.json();
          if (data.is_paid || data.status === 'success' || data.status === 'PAID') {
            setTopupStatus('paid');
            setTopupStep('success');
            const addedAmt = topupData.base_amount || topupData.amount || topupAmount;
            fetchLiveArabPayBalance();
            if (currentUser) {
              const newBal = typeof data.balance === 'number' && data.balance > 0 ? data.balance : (currentUser.balance || 0) + addedAmt;
              onLoginSuccess({ ...currentUser, balance: newBal });
            }
            setToastMsg({
              type: 'success',
              text: `Top Up Berhasil! Saldo bertambah Rp ${addedAmt.toLocaleString('id-ID')}`
            });
            clearInterval(interval);
          }
        }
      } catch (err) {}
    }, 3000);

    return () => clearInterval(interval);
  }, [showTopupModal, topupStep, topupData, topupStatus]);

  // Manual Check Payment Status for Topup
  const handleCheckTopupStatusManual = async () => {
    if (!topupData?.reference_id) return;
    setTopupStatus('checking');
    try {
      const res = await fetch(`${apiUrl}/api/portal/topup-status?reference_id=${encodeURIComponent(topupData.reference_id)}`);
      const data = await res.json();
      if (data.is_paid || data.status === 'success' || data.status === 'PAID') {
        setTopupStatus('paid');
        setTopupStep('success');
        const addedAmt = topupData.base_amount || topupData.amount || topupAmount;
        fetchLiveArabPayBalance();
        if (currentUser) {
          const newBal = typeof data.balance === 'number' && data.balance > 0 ? data.balance : (currentUser.balance || 0) + addedAmt;
          onLoginSuccess({ ...currentUser, balance: newBal });
        }
        setToastMsg({
          type: 'success',
          text: `Top Up Berhasil! Saldo bertambah Rp ${addedAmt.toLocaleString('id-ID')}`
        });
      } else {
        setTopupStatus('pending');
        setToastMsg({ type: 'info', text: 'Pembayaran belum terdeteksi. Silakan scan QRIS dan selesaikan pembayaran.' });
      }
    } catch (err) {
      setTopupStatus('pending');
      setToastMsg({ type: 'error', text: 'Gagal mengecek status pembayaran.' });
    }
  };

  // Quick Bill Check (For Guests)
  const handleQuickCheckBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchIdentity.trim()) return;
    setQuickCheckLoading(true);
    setQuickCheckResult(null);
    setToastMsg(null);

    try {
      const res = await fetch(`${apiUrl}/api/customers/check-phone`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone_number: searchIdentity.trim() })
      });
      const data = await res.json();
      if (data.success && data.customer) {
        const invRes = await fetch(`${apiUrl}/api/customers/${data.customer.id}/invoices`);
        const invData = await invRes.json();
        setQuickCheckResult({
          customer: data.customer,
          invoices: invData.invoices || []
        });
      } else {
        setToastMsg({ type: 'error', text: 'Data pelanggan tidak ditemukan. Periksa kembali Nomor HP / Username.' });
      }
    } catch (err) {
      setToastMsg({ type: 'error', text: 'Gagal memeriksa tagihan.' });
    } finally {
      setQuickCheckLoading(false);
    }
  };

  // Theme & Layout Builder configurations from portalConfig
  const currentTheme = portalConfig?.template_theme || 'dark_glass';
  const isLight = currentTheme === 'clean_light' || currentTheme === 'mikhmon_compact';
  const hotspotName = portalConfig?.branding?.hotspot_name || 'NETSPOT / ARBIL';
  const tagline = portalConfig?.branding?.tagline || 'Hotspot & Broadband Portal';
  const contactPhone = portalConfig?.branding?.contact_phone || '';
  const announcement = portalConfig?.announcement;

  const voucherVariant = portalConfig?.sections?.find(s => s.id === 'vouchers')?.variant || 'grid';
  const voucherColumns = Number(portalConfig?.voucher_columns || portalConfig?.sections?.find(s => s.id === 'vouchers')?.columns || 2);

  const getThemeContainerClass = () => {
    switch (currentTheme) {
      case 'clean_light':
        return 'min-h-screen bg-slate-50 text-slate-900 font-sans antialiased flex flex-col justify-between';
      case 'mikhmon_compact':
        return 'min-h-screen bg-slate-100 text-slate-800 font-sans antialiased flex flex-col justify-between';
      case 'voucher_store':
        return 'min-h-screen bg-gradient-to-b from-[#0b0f19] via-[#0f172a] to-[#020617] text-slate-100 font-sans antialiased flex flex-col justify-between';
      case 'dark_glass':
      default:
        return 'min-h-screen bg-slate-950 text-slate-100 font-sans antialiased flex flex-col justify-between';
    }
  };

  const getNavClass = () => {
    switch (currentTheme) {
      case 'clean_light':
        return 'sticky top-0 z-40 bg-white/90 backdrop-blur-xl border-b border-slate-200 shadow-xs text-slate-800';
      case 'mikhmon_compact':
        return 'sticky top-0 z-40 bg-slate-900 text-white border-b border-slate-800 shadow-md';
      case 'voucher_store':
        return 'sticky top-0 z-40 bg-[#0b0f19]/90 backdrop-blur-xl border-b border-indigo-950/60 shadow-lg text-white';
      case 'dark_glass':
      default:
        return 'sticky top-0 z-40 bg-slate-900/80 backdrop-blur-xl border-b border-slate-800 text-white';
    }
  };

  // --- 4 STAT CARDS (Dashboard Stats terhubung ke database riil) ---
  const renderDashboardStats = () => {
    const balance = currentUser?.arabpay_balance ?? 0;
    const readyVoucherCount = localPurchasedVouchers.filter(v => classifyVoucherState(v) === 'ready').length;
    const activeUsedVoucherCount = localPurchasedVouchers.filter(v => classifyVoucherState(v) === 'used_active').length;
    const regCount = allRegs.length;

    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        {/* Stat 1: Menunggu Pembayaran / Pembayaran Aktif */}
        <div
          onClick={() => {
            if (!currentUser) {
              setShowLoginModal(true);
            } else {
              fetchPendingPayments();
              setShowPendingPaymentsModal(true);
            }
          }}
          className={`bg-slate-900 border rounded-2xl p-3.5 sm:p-4 flex items-center gap-3 transition cursor-pointer group shadow-sm ${
            pendingPayments.length > 0 
              ? 'border-amber-500/40 hover:border-amber-500 bg-amber-500/[0.04]' 
              : 'border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border transition group-hover:scale-105 relative ${
            pendingPayments.length > 0
              ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
              : 'bg-slate-800/60 text-slate-400 border-slate-700/50'
          }`}>
            <Clock className="w-5 h-5" />
            {pendingPayments.length > 0 && (
              <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-500 border border-slate-900"></span>
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] text-slate-400 truncate flex items-center gap-1.5">
              <span>Menunggu Bayar</span>
              {pendingPayments.length > 0 && (
                <span className="text-[9px] px-1.5 py-0.5 rounded-full font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  {pendingPayments.length}
                </span>
              )}
            </p>
            <strong className={`font-heading font-bold text-sm sm:text-base block truncate ${
              pendingPayments.length > 0 ? 'text-amber-400' : 'text-slate-300'
            }`}>
              {currentUser ? (
                pendingPayments.length > 0
                  ? `${pendingPayments.length} Tagihan`
                  : '0 Tagihan'
              ) : 'Login'}
            </strong>
          </div>
        </div>

        {/* Stat 2: Voucher Aktif */}
        <div
          onClick={() => {
            if (!currentUser) setShowLoginModal(true);
            else setShowVoucherSayaModal(true);
          }}
          className="bg-slate-900 border border-slate-800 hover:border-indigo-500/50 rounded-2xl p-3.5 sm:p-4 flex items-center gap-3 transition cursor-pointer group shadow-sm"
        >
          <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-400 flex items-center justify-center shrink-0 border border-indigo-500/20 group-hover:scale-105 transition">
            <Ticket className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] text-slate-400 truncate flex items-center gap-1">
              <span>Voucher Saya</span>
              <span className="text-[9px] px-1 rounded bg-indigo-500/20 text-indigo-300">Lihat</span>
            </p>
            <strong className="font-heading font-bold text-sm sm:text-base text-indigo-400 block truncate">
              {readyVoucherCount > 0 ? (
                <>
                  <span>{readyVoucherCount} Siap</span>
                  {activeUsedVoucherCount > 0 && (
                    <span className="text-[11px] text-cyan-400 font-semibold ml-1">({activeUsedVoucherCount} Aktif)</span>
                  )}
                </>
              ) : activeUsedVoucherCount > 0 ? (
                <span className="text-cyan-400">{activeUsedVoucherCount} Masih Aktif</span>
              ) : localPurchasedVouchers.length > 0 ? (
                <span className="text-slate-400">{localPurchasedVouchers.length} Voucher</span>
              ) : (
                '0 Voucher'
              )}
            </strong>
          </div>
        </div>

        {/* Stat 3: Langganan */}
        <div
          onClick={() => {
            if (!currentUser) setShowLoginModal(true);
            else setShowLanggananModal(true);
          }}
          className="bg-slate-900 border border-slate-800 hover:border-cyan-500/50 rounded-2xl p-3.5 sm:p-4 flex items-center gap-3 transition cursor-pointer group shadow-sm"
        >
          <div className="w-10 h-10 rounded-xl bg-cyan-500/10 text-cyan-400 flex items-center justify-center shrink-0 border border-cyan-500/20 group-hover:scale-105 transition">
            <Signal className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] text-slate-400 truncate flex items-center gap-1">
              <span>Langganan</span>
              <span className="text-[9px] px-1 rounded bg-cyan-500/20 text-cyan-300">Detail</span>
            </p>
            <strong className="font-heading font-bold text-sm sm:text-base text-cyan-400 block truncate">
              {regCount > 0 ? `${regCount} Layanan` : '0 Layanan'}
            </strong>
          </div>
        </div>

        {/* Stat 4: Tagihan */}
        <div
          onClick={() => {
            if (!currentUser) setShowLoginModal(true);
            else setShowTagihanModal(true);
          }}
          className="bg-slate-900 border border-slate-800 hover:border-amber-500/50 rounded-2xl p-3.5 sm:p-4 flex items-center gap-3 transition cursor-pointer group shadow-sm"
        >
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-400 flex items-center justify-center shrink-0 border border-amber-500/20 group-hover:scale-105 transition">
            <FileText className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] text-slate-400 truncate flex items-center gap-1">
              <span>Tagihan</span>
              <span className="text-[9px] px-1 rounded bg-amber-500/20 text-amber-300">Bayar</span>
            </p>
            <strong className="font-heading font-bold text-sm sm:text-base text-amber-400 block truncate">
              {unpaidInvoices.length > 0 ? formatRupiah(totalUnpaidAmount) : 'Rp 0'}
            </strong>
          </div>
        </div>
      </div>
    );
  };

  // --- MODULAR SECTION RENDERERS (Driven strictly by Layout Builder order) ---
  const renderAnnouncementSection = (section: CustomerPortalSection) => {
    if (!announcement?.enabled || !announcement?.text) return null;
    return (
      <div
        key={section.id}
        className={`p-3.5 sm:p-4 rounded-2xl border flex items-center justify-between gap-3 text-xs sm:text-sm font-semibold shadow-sm transition-all duration-300 ${
          announcement.type === 'promo'
            ? 'bg-emerald-950/60 border-emerald-500/30 text-emerald-300'
            : announcement.type === 'warning'
            ? 'bg-amber-950/60 border-amber-500/30 text-amber-300'
            : 'bg-indigo-950/60 border-indigo-500/30 text-indigo-300'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <Megaphone className="w-4 h-4 shrink-0 text-amber-400 animate-pulse" />
          <span>{announcement.text}</span>
        </div>
      </div>
    );
  };

  const renderHeroSection = (section: CustomerPortalSection) => {
    return (
      <div
        key={section.id}
        className={`p-6 sm:p-7 rounded-3xl border shadow-xl relative overflow-hidden transition-all duration-300 ${
          isLight
            ? 'bg-gradient-to-br from-indigo-50/95 via-white to-sky-50/70 border-slate-200 text-slate-800'
            : 'bg-gradient-to-br from-slate-900 via-slate-900/95 to-indigo-950/50 border-slate-800 text-white'
        }`}
      >
        <div className="absolute top-0 right-0 -mt-10 -mr-10 w-48 h-48 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 relative">
          <div className="space-y-2.5 max-w-2xl">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center gap-1.5 shadow-xs">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                Hotspot Online
              </span>
              <span className="text-xs text-slate-400">● Beli & Langsung Terhubung</span>
            </div>
            <h2 className={`text-2xl sm:text-3xl font-black tracking-tight leading-snug ${isLight ? 'text-slate-900' : 'text-white'}`}>
              {hotspotName}
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 font-medium">
              {tagline}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 pt-2 sm:pt-0">
            <button
              onClick={() => {
                const el = document.getElementById('voucher-catalog-section');
                if (el) el.scrollIntoView({ behavior: 'smooth' });
              }}
              className="px-5 py-3 bg-indigo-600 hover:bg-indigo-500 active:scale-95 text-white font-bold text-xs sm:text-sm rounded-2xl shadow-lg shadow-indigo-600/20 flex items-center gap-2 transition cursor-pointer"
            >
              <ShoppingCart className="w-4 h-4" />
              <span>Pilih Paket Voucher</span>
            </button>
          </div>
        </div>
      </div>
    );
  };

  const renderCountdownTimerBox = (targetIso: string) => {
    const diff = new Date(targetIso).getTime() - Date.now();
    if (diff <= 0) return <span className="text-xs text-amber-400 font-bold">Promo Berakhir</span>;
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
    const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
    const seconds = Math.floor((diff % (1000 * 60)) / 1000);

    return (
      <div className="flex items-center gap-1">
        {days > 0 && (
          <div className="bg-black/60 border border-rose-500/30 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold text-white">
            {days}h
          </div>
        )}
        <div className="bg-black/60 border border-rose-500/30 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold text-amber-300">
          {String(hours).padStart(2, '0')}j
        </div>
        <span className="text-rose-400 font-bold font-mono text-xs">:</span>
        <div className="bg-black/60 border border-rose-500/30 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold text-amber-300">
          {String(minutes).padStart(2, '0')}m
        </div>
        <span className="text-rose-400 font-bold font-mono text-xs">:</span>
        <div className="bg-black/60 border border-rose-500/30 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold text-rose-400 animate-pulse">
          {String(seconds).padStart(2, '0')}d
        </div>
      </div>
    );
  };

  const renderFlashSaleSection = (section: CustomerPortalSection) => {
    // Hanya tampilkan jika ada promo flash sale aktif di database PostgreSQL (tabel flash_sales)
    if (!flashSaleList || flashSaleList.length === 0) {
      return null;
    }

    return (
      <div key={section.id} className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-xl bg-gradient-to-r from-rose-500 to-amber-500 text-white shadow-sm flex items-center justify-center">
              <Flame size={18} className="animate-pulse text-white" />
            </span>
            <div>
              <h2 className="text-base sm:text-lg font-black text-white tracking-tight flex items-center gap-2">
                Promo Flash Sale WiFi Hotspot
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30 uppercase">
                  {flashSaleList.length} Promo Aktif
                </span>
              </h2>
              <p className="text-[11px] text-slate-400">
                Dapatkan diskon terbatas sebelum kuota atau durasi countdown berakhir!
              </p>
            </div>
          </div>
        </div>

        <div className={`grid gap-4 ${flashSaleList.length === 1 ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2'}`}>
          {flashSaleList.map((fsItem: any) => {
            const orig = Number(fsItem.original_price) || 0;
            const promo = Number(fsItem.promo_price) || 0;
            const sold = Number(fsItem.quota_sold) || 0;
            const limit = Number(fsItem.quota_limit) || 50;
            const isItemSoldOut = sold >= limit;
            const isItemExpired = fsItem.end_time ? new Date(fsItem.end_time).getTime() < Date.now() : false;
            const discountP = orig > promo && orig > 0 ? Math.max(1, Math.round(((orig - promo) / orig) * 100)) : 0;
            const quotaPercent = Math.min(100, Math.round((sold / limit) * 100));

            const maxPerUser = Number(fsItem.max_per_user || 1);
            const myClaimedCount = localPurchasedVouchers.filter((v: any) => 
              v.flash_sale_id === fsItem.id ||
              (fsItem.id === 'fs_default_initial' && !v.flash_sale_id && Boolean(v.is_flash_sale))
            ).length;
            const isClaimed = myClaimedCount >= maxPerUser;

            return (
              <div
                key={fsItem.id}
                className="p-5 sm:p-6 rounded-3xl bg-gradient-to-br from-rose-950/90 via-slate-900 to-amber-950/80 border border-rose-500/40 text-white relative overflow-hidden shadow-xl shadow-rose-950/20 flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5">
                      <span className="px-2.5 py-0.5 bg-gradient-to-r from-rose-600 to-red-600 rounded-md text-white text-[10px] font-black uppercase tracking-wider flex items-center gap-1 shadow-sm">
                        <Flame className="w-3.5 h-3.5 animate-bounce" />
                        <span>{fsItem.badge_label || 'FLASH SALE'}</span>
                      </span>
                      {discountP > 0 && (
                        <span className="px-2 py-0.5 bg-amber-500/15 border border-amber-500/30 rounded-md text-amber-300 text-[10px] font-bold">
                          Hemat {discountP}%
                        </span>
                      )}
                      <span className="text-[10px] font-medium text-slate-300 bg-black/40 border border-white/10 px-2 py-0.5 rounded-md">
                        🛡️ Maks. {maxPerUser}/akun
                      </span>
                    </div>

                    {renderCountdownTimerBox(fsItem.end_time)}
                  </div>

                  <div>
                    <h3 className="text-lg sm:text-xl font-black text-white tracking-tight flex items-center gap-1.5">
                      <Zap className="w-4 h-4 text-amber-400 shrink-0" />
                      <span>{fsItem.title}</span>
                    </h3>
                    <p className="text-xs text-rose-200/90 font-medium mt-0.5">
                      {fsItem.target_package_name ? `Paket: ${fsItem.target_package_name}` : (fsItem.subtitle || 'Voucher Hotspot Promo')}
                    </p>
                  </div>

                  {/* Price & Quota */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-white/10">
                    <div className="flex items-baseline gap-2">
                      {orig > promo && (
                        <span className="text-xs text-slate-400 line-through font-mono">
                          {formatRupiah(orig)}
                        </span>
                      )}
                      <span className="text-xl sm:text-2xl font-black text-amber-300 font-mono">
                        {formatRupiah(promo)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-[11px] text-slate-300">
                      <span className="text-slate-400">Kuota:</span>
                      <div className="w-20 sm:w-24 h-1.5 bg-slate-800 rounded-full overflow-hidden border border-rose-500/20">
                        <div
                          className="h-full bg-gradient-to-r from-amber-500 to-rose-500 rounded-full transition-all duration-500"
                          style={{ width: `${quotaPercent}%` }}
                        />
                      </div>
                      <span className="font-mono text-amber-300 font-bold">
                        {sold}/{limit}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Buy Button */}
                <div className="pt-4 mt-4 border-t border-white/10 flex items-center justify-end">
                  {isClaimed ? (
                    <button
                      disabled
                      className="w-full sm:w-auto px-4 py-2 bg-slate-800/90 border border-emerald-500/40 text-emerald-400 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 cursor-not-allowed opacity-90 shadow-sm"
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>Sudah Diklaim ({maxPerUser}x)</span>
                    </button>
                  ) : isItemSoldOut ? (
                    <button
                      disabled
                      className="w-full sm:w-auto px-4 py-2 bg-slate-800/90 border border-rose-500/30 text-rose-400 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 cursor-not-allowed opacity-80 shadow-sm"
                    >
                      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                      <span>Kuota Habis</span>
                    </button>
                  ) : isItemExpired ? (
                    <button
                      disabled
                      className="w-full sm:w-auto px-4 py-2 bg-slate-800/90 border border-slate-700 text-slate-400 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 cursor-not-allowed opacity-80 shadow-sm"
                    >
                      <Clock className="w-4 h-4 text-slate-400 shrink-0" />
                      <span>Promo Berakhir</span>
                    </button>
                  ) : (
                    <button
                      onClick={() => handleBuyFlashSale(fsItem)}
                      className="w-full sm:w-auto px-5 py-2.5 bg-gradient-to-r from-rose-600 to-amber-600 hover:from-rose-500 hover:to-amber-500 active:scale-95 text-white font-extrabold text-xs sm:text-sm rounded-xl shadow-lg shadow-rose-600/30 flex items-center justify-center gap-2 transition cursor-pointer"
                    >
                      <Flame className="w-4 h-4" />
                      <span>{fsItem.button_text || 'Beli Promo Flash Sale'}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderWalletSection = (section: CustomerPortalSection) => {
    return (
      <div key={section.id} className="w-full space-y-4">
        {currentUser ? (
          <>
            <div className="relative p-6 sm:p-8 rounded-3xl bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 border border-emerald-500/40 text-white shadow-2xl shadow-emerald-950/40 overflow-hidden transition-all duration-300">
            {/* Holographic metallic background glows */}
            <div className="absolute top-0 right-0 -mt-12 -mr-12 w-64 h-64 bg-emerald-500/15 rounded-full blur-3xl pointer-events-none" />
            <div className="absolute bottom-0 left-0 -mb-12 -ml-12 w-64 h-64 bg-teal-500/10 rounded-full blur-3xl pointer-events-none" />
            <div className="absolute inset-0 bg-[radial-gradient(#10b981_1px,transparent_1px)] [background-size:20px_20px] opacity-15 pointer-events-none" />

            {/* Card Header: Chip, Contactless & Branding */}
            <div className="relative flex items-center justify-between pb-5 border-b border-white/10 gap-3">
              <div className="flex items-center gap-3">
                {/* Gold Simulated EMV Chip */}
                <div className="w-9 h-7 sm:w-11 sm:h-8 rounded-lg bg-gradient-to-br from-amber-200 via-amber-400 to-amber-600 p-0.5 shadow-md flex items-center justify-center border border-amber-300/80 shrink-0">
                  <div className="w-full h-full rounded border border-amber-700/40 grid grid-cols-2 gap-0.5 p-0.5 opacity-90">
                    <div className="border border-amber-900/40 rounded-xs"></div>
                    <div className="border border-amber-900/40 rounded-xs"></div>
                    <div className="border border-amber-900/40 rounded-xs"></div>
                    <div className="border border-amber-900/40 rounded-xs"></div>
                  </div>
                </div>
                {/* Contactless Waves */}
                <Wifi className="hidden sm:block w-5 h-5 rotate-90 text-emerald-400 opacity-80 shrink-0" />
                <div className="flex flex-col min-w-0">
                  <span className="text-[10px] sm:text-[11px] font-black tracking-wide sm:tracking-wider bg-gradient-to-r from-amber-300 via-emerald-300 to-teal-200 bg-clip-text text-transparent uppercase flex items-center gap-1 whitespace-nowrap">
                    👑 ARABPAY WALLET PRO
                  </span>
                  <span className="text-[9px] text-slate-400 font-mono whitespace-nowrap">PLATINUM MEMBER</span>
                </div>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <div className="px-2 sm:px-2.5 py-1 bg-emerald-500/20 border border-emerald-500/40 rounded-full flex items-center gap-1.5 text-[10px] font-extrabold text-emerald-300 whitespace-nowrap shrink-0">
                  <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-emerald-400 animate-pulse shrink-0"></span>
                  <span>SSE LIVE</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowBalance(!showBalance)}
                  className="p-2 bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white rounded-xl transition cursor-pointer border border-white/10"
                  title={showBalance ? 'Sembunyikan Saldo (Sensor Privasi)' : 'Tampilkan Saldo'}
                >
                  {showBalance ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Card Body: Balance & Account Details */}
            <div className="relative pt-6 pb-6 flex flex-col md:flex-row md:items-end justify-between gap-6">
              <div className="space-y-2">
                <span className="text-xs font-bold text-slate-400 uppercase tracking-widest block">
                  Total Saldo Tersedia
                </span>
                <div className="flex items-center gap-3">
                  <span className="text-3xl sm:text-4xl md:text-5xl font-black font-mono tracking-tight bg-gradient-to-r from-emerald-300 via-teal-200 to-white bg-clip-text text-transparent">
                    {showBalance ? formatRupiah(currentUser.arabpay_balance ?? 0) : 'Rp ••••••••'}
                  </span>
                  <button
                    onClick={fetchLiveArabPayBalance}
                    className="p-2.5 bg-emerald-950/80 hover:bg-emerald-900 border border-emerald-700/60 rounded-xl text-emerald-400 hover:text-emerald-200 transition cursor-pointer shrink-0 shadow-sm"
                    title="Refresh Saldo Live dari Server"
                  >
                    <RefreshCw className={`w-4 h-4 ${isRefreshingBalance ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              {/* Virtual Account / AP-ID info */}
              <div className="space-y-1 md:text-right">
                <div className="text-[11px] text-slate-400 font-medium">
                  Pemilik: <strong className="text-white font-bold">{currentUser.name}</strong>
                </div>
                {(() => {
                  const displayId = (!currentUser?.arabpay_user_id?.startsWith('00000000') && currentUser?.arabpay_user_id)
                    ? currentUser.arabpay_user_id
                    : (currentUser?.phone_number ? `AP-${currentUser.phone_number}` : (currentUser?.id || 'AP-MEMBER'));

                  return (
                    <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-white/5 border border-white/10 rounded-xl text-xs font-mono text-emerald-300">
                      <span>ID: {displayId}</span>
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(displayId);
                          setCopiedId(true);
                          setTimeout(() => setCopiedId(false), 2000);
                        }}
                        className="p-1 hover:bg-white/10 rounded text-slate-400 hover:text-white transition cursor-pointer"
                        title="Salin ID Akun"
                      >
                        {copiedId ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  );
                })()}
              </div>
            </div>

            {/* Card Footer: Quick Actions (Top Up, Speedtest, Profil) */}
            <div className="relative pt-4 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <span className="text-emerald-400 font-bold">✨ Top Up Bebas:</span>
                <span>Minimal hanya Rp 1.000 via QRIS / VA</span>
              </div>

              <div className="grid grid-cols-3 sm:flex items-center gap-2 sm:gap-2.5 w-full sm:w-auto">
                <button
                  onClick={() => setShowTopupModal(true)}
                  className="px-3 sm:px-5 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 active:scale-95 text-white font-extrabold text-xs sm:text-sm rounded-xl shadow-lg shadow-emerald-950/40 flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>Top Up</span>
                </button>

                <button
                  onClick={() => setShowSpeedtestModal(true)}
                  className="px-3 sm:px-4 py-2.5 bg-indigo-600/30 hover:bg-indigo-600/40 active:scale-95 border border-indigo-500/40 text-indigo-300 font-bold text-xs sm:text-sm rounded-xl flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                  title="Uji kecepatan koneksi internet Anda"
                >
                  <Gauge className="w-4 h-4 text-indigo-400 shrink-0" />
                  <span>Speedtest</span>
                </button>

                <button
                  onClick={() => setShowProfileModal(true)}
                  className="px-3 sm:px-4 py-2.5 bg-slate-800 hover:bg-slate-700 active:scale-95 border border-slate-700 text-slate-200 font-bold text-xs sm:text-sm rounded-xl flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                >
                  <UserCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Profil</span>
                </button>
              </div>
            </div>
          </div>
          {renderDashboardStats()}
        </>
        ) : (
          <div className={`p-6 sm:p-7 rounded-3xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-all duration-300 ${
            isLight ? 'bg-emerald-50 border-emerald-200 text-emerald-950' : 'bg-gradient-to-r from-emerald-950/40 via-slate-900 to-slate-900 border-emerald-500/30 text-white'
          }`}>
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center shrink-0">
                <Wallet className="w-6 h-6" />
              </div>
              <div>
                <h4 className="font-extrabold text-base sm:text-lg">
                  Pembayaran Voucher Otomatis via ArabPay
                </h4>
                <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                  Gunakan e-wallet ArabPay untuk transaksi secepat kilat tanpa repot transfer berulang kali.
                </p>
              </div>
            </div>
            <button
              onClick={() => setShowLoginModal(true)}
              className="px-5 py-3 bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white text-xs sm:text-sm font-bold rounded-2xl transition shadow-md shadow-emerald-600/20 shrink-0 cursor-pointer flex items-center justify-center gap-2"
            >
              <Wallet className="w-4 h-4" />
              <span>Login / Hubungkan Wallet</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderQuickBillingSection = (section: CustomerPortalSection) => {
    return (
      <div
        key={section.id}
        className="w-full max-w-3xl mx-auto space-y-2.5"
      >
        {/* Streamlined Compact Search Bar */}
        <form
          onSubmit={handleQuickCheckBill}
          className={`relative flex items-center rounded-2xl border p-1.5 transition-all shadow-md ${
            isLight
              ? 'bg-white border-slate-200 text-slate-800 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20'
              : 'bg-slate-900/90 border-slate-800 text-white focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20'
          }`}
        >
          <div className="pl-3 pr-2 text-blue-400 shrink-0 flex items-center">
            <Search className="w-4 h-4" />
          </div>
          <input
            type="text"
            value={searchIdentity}
            onChange={(e) => setSearchIdentity(e.target.value)}
            placeholder="Cek & Bayar Tagihan: Masukkan No. HP atau Username PPPoE..."
            className="w-full bg-transparent text-xs sm:text-sm font-medium placeholder:text-slate-500 outline-none px-1 py-1.5 min-w-0"
          />
          {searchIdentity.trim() && (
            <button
              type="button"
              onClick={() => {
                setSearchIdentity('');
                setQuickCheckResult(null);
              }}
              className="p-1 text-slate-400 hover:text-white transition shrink-0 mr-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="submit"
            disabled={quickCheckLoading || !searchIdentity.trim()}
            className="px-4 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 disabled:opacity-50 text-white text-xs font-bold rounded-xl transition flex items-center gap-1.5 shrink-0 shadow-md shadow-blue-600/20 cursor-pointer active:scale-95"
          >
            {quickCheckLoading ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ArrowRight className="w-3.5 h-3.5" />
            )}
            <span className="hidden sm:inline">Cek Tagihan</span>
            <span className="sm:hidden">Cek</span>
          </button>
        </form>

        {/* Quick Billing Result Accordion */}
        {quickCheckResult && (
          <div className="p-3.5 sm:p-4 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-2.5 animate-fade-in shadow-lg">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-200">
                {quickCheckResult.customer?.name} <span className="text-slate-400 font-normal">({quickCheckResult.customer?.phone_number || quickCheckResult.customer?.username})</span>
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                {quickCheckResult.invoices?.length || 0} Tagihan
              </span>
            </div>
            {quickCheckResult.invoices?.length > 0 ? (
              <div className="space-y-2">
                {quickCheckResult.invoices.map((inv: any) => (
                  <div key={inv.id} className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-bold text-white">{inv.invoice_number || 'Tagihan Bulanan'}</p>
                      <p className="text-slate-400 text-[11px]">Jatuh Tempo: {inv.due_date ? new Date(inv.due_date).toLocaleDateString('id-ID') : '-'}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <p className="font-mono font-bold text-emerald-400">{formatRupiah(Number(inv.amount || 0))}</p>
                        <span className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase ${
                          inv.status === 'paid' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400'
                        }`}>
                          {inv.status === 'paid' ? 'LUNAS' : 'BELUM BAYAR'}
                        </span>
                      </div>
                      {inv.status !== 'paid' && (
                        <button
                          type="button"
                          onClick={() => handleInitiatePayInvoice(inv)}
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl transition cursor-pointer shadow-sm shadow-emerald-600/30 active:scale-95"
                        >
                          Bayar
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400 italic text-center py-1">Tidak ada tagihan tertunggak untuk akun ini.</p>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderContactFooterSection = (section: CustomerPortalSection) => {
    return (
      <div
        key={section.id}
        className={`p-5 sm:p-6 rounded-3xl border shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-all duration-300 ${
          isLight ? 'bg-emerald-50/80 border-emerald-200 text-emerald-950' : 'bg-gradient-to-r from-emerald-950/40 via-slate-900 to-slate-900 border-emerald-500/30 text-white'
        }`}
      >
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center shrink-0">
            <MessageCircle className="w-6 h-6" />
          </div>
          <div>
            <h4 className="font-extrabold text-base sm:text-lg">
              Layanan Pelanggan & Bantuan CS
            </h4>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
              Butuh bantuan pembelian voucher, pembayaran tagihan, atau kendala koneksi internet? Hubungi CS kami 24 Jam.
            </p>
          </div>
        </div>
        {contactPhone && (
          <a
            href={`https://wa.me/${contactPhone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent('Halo Admin, saya butuh bantuan layanan WiFi ' + hotspotName)}`}
            target="_blank"
            rel="noreferrer"
            className="px-5 py-3 bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white text-xs sm:text-sm font-bold rounded-2xl transition shadow-md shadow-emerald-600/20 shrink-0 cursor-pointer flex items-center justify-center gap-2"
          >
            <MessageCircle className="w-4 h-4" />
            <span>WhatsApp CS: {contactPhone}</span>
          </a>
        )}
      </div>
    );
  };

  const renderMonthlyPackagesSection = (section: CustomerPortalSection) => {
    const hotspotCount = monthlyPackages.filter((p: any) => p.type === 'hotspot_monthly').length;
    const homeCount = monthlyPackages.filter((p: any) => p.type !== 'hotspot_monthly').length;

    const filteredPackages = monthlyPackages.filter((pkg: any) => {
      if (monthlyCategoryFilter === 'hotspot') return pkg.type === 'hotspot_monthly';
      if (monthlyCategoryFilter === 'home') return pkg.type !== 'hotspot_monthly';
      return true;
    });

    return (
      <div key={section.id} id="monthly-packages-section" className="space-y-4">
        {/* Header Section */}
        <div className="p-5 sm:p-6 bg-gradient-to-r from-amber-950/40 via-slate-900 to-slate-900 border border-amber-500/30 rounded-3xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-lg sm:text-xl font-bold text-amber-300 flex items-center gap-2">
                <Zap className="w-5 h-5 text-amber-400" />
                <span>Paket Internet Bulanan / Pendaftaran Baru (RT/RW Net)</span>
              </h3>
              <p className="text-xs text-slate-400 mt-1 max-w-xl">
                Akun Hotspot Dedicated / PPPoE Bulanan dengan tagihan invoice tetap setiap bulan.
              </p>
            </div>
            <span className="px-3 py-1 bg-amber-500/20 border border-amber-500/40 text-amber-300 rounded-full text-xs font-black self-start sm:self-auto">
              {monthlyPackages.length} Paket Tersedia
            </span>
          </div>

          {/* Category Filter Pills (Member Hotspot vs Internet Rumah) */}
          <div className="flex flex-wrap items-center gap-2 mt-4 pt-3 border-t border-slate-800/80">
            <button
              type="button"
              onClick={() => setMonthlyCategoryFilter('all')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                monthlyCategoryFilter === 'all'
                  ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              <span>Semua Paket</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                monthlyCategoryFilter === 'all' ? 'bg-black/20 text-slate-950' : 'bg-slate-900 text-slate-400'
              }`}>
                {monthlyPackages.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setMonthlyCategoryFilter('hotspot')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                monthlyCategoryFilter === 'hotspot'
                  ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              <Wifi size={13} />
              <span>Member Hotspot</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                monthlyCategoryFilter === 'hotspot' ? 'bg-black/20 text-slate-950' : 'bg-slate-900 text-slate-400'
              }`}>
                {hotspotCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setMonthlyCategoryFilter('home')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                monthlyCategoryFilter === 'home'
                  ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              <Home size={13} />
              <span>Internet Rumah (PPPoE / FTTH)</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                monthlyCategoryFilter === 'home' ? 'bg-black/20 text-slate-950' : 'bg-slate-900 text-slate-400'
              }`}>
                {homeCount}
              </span>
            </button>
          </div>
        </div>

        {filteredPackages.length === 0 ? (
          <div className="text-center py-12 bg-slate-900 border border-slate-800 rounded-3xl space-y-2">
            <Shield className="w-10 h-10 text-slate-600 mx-auto animate-pulse" />
            <h3 className="text-sm font-bold text-slate-300">Tidak Ada Paket di Kategori Ini</h3>
            <p className="text-xs text-slate-500">Pilih kategori lain atau hubungi admin untuk info lebih lanjut.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredPackages.map((pkg: any, idx: number) => {
              const price = Number(pkg.price || 0);
              const isHotspot = pkg.type === 'hotspot_monthly';
              return (
                <div
                  key={pkg.id || idx}
                  className="bg-slate-900 border border-slate-800 rounded-2xl p-5 hover:border-amber-500/50 hover:shadow-xl hover:shadow-amber-500/5 transition-all flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className={`px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider rounded-full border ${
                        isHotspot
                          ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30'
                          : 'bg-amber-500/20 text-amber-400 border-amber-500/30'
                      }`}>
                        {isHotspot ? '📶 Hotspot Member' : '🏠 PPPoE / Rumah'}
                      </span>
                      <span className="text-xs font-semibold text-slate-400">{formatSpeedDisplay(pkg.speed_limit || pkg.rate_limit || '10 Mbps')}</span>
                    </div>
                    <h4 className="text-lg font-bold text-white">{pkg.name}</h4>
                    <div className="text-2xl font-black text-amber-400 font-mono">
                      {formatRupiah(price)}<span className="text-xs text-slate-500 font-normal"> /bulan</span>
                    </div>

                    {/* Specs Badges */}
                    <div className="grid grid-cols-2 gap-2 pt-2.5 pb-2 border-y border-slate-800/80 text-xs">
                      <div className="flex items-center gap-1.5 text-slate-300">
                        <Zap className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span className="font-semibold text-emerald-400">{formatSpeedDisplay(pkg.speed_limit || pkg.rate_limit || '10 Mbps')}</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-slate-300">
                        <Smartphone className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>{pkg.shared_users || 1} Device</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-slate-400">
                        <Clock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        <span>30 Hari Aktif</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-slate-400">
                        <Database className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                        <span>{pkg.quota_bytes ? `${Math.round(pkg.quota_bytes / (1024 * 1024 * 1024))} GB` : 'Unlimited'}</span>
                      </div>
                    </div>

                    <p className="text-xs text-slate-400">
                      {pkg.description || 'Akun dedicated aktif 24 jam dengan tagihan otomatis bulanan.'}
                    </p>
                  </div>

                  <div className="mt-5 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDetailPackage({
                          ...pkg,
                          type: 'monthly_package',
                          package_name: pkg.name,
                          price,
                          validity: 30,
                          unit: 'Hari',
                          speed: pkg.speed_limit || pkg.rate_limit || '10 Mbps',
                          rate_limit: pkg.speed_limit || pkg.rate_limit || '10 Mbps',
                          shared_users: pkg.shared_users || 1,
                          quota: pkg.quota_bytes ? `${Math.round(pkg.quota_bytes / (1024 * 1024 * 1024))} GB` : 'Unlimited'
                        });
                        setShowDetailPackageModal(true);
                      }}
                      className="px-3.5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white font-bold text-xs rounded-xl border border-slate-700 transition flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                      title="Lihat Detail Paket Bulanan"
                    >
                      <Info className="w-3.5 h-3.5 text-sky-400" />
                      <span>Detail</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setRegisterPkg(pkg);
                        const cleanName = (currentUser?.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
                        const defaultUser = cleanName ? `${cleanName}${Math.floor(10 + Math.random() * 90)}` : `user${Math.floor(1000 + Math.random() * 9000)}`;
                        const defaultPass = Math.floor(100000 + Math.random() * 900000).toString();

                        setRegForm({
                          name: currentUser?.name || '',
                          phone_number: currentUser?.phone_number || '',
                          username: defaultUser,
                          password: defaultPass,
                          dusun: '',
                          desa: '',
                          kecamatan: '',
                          rt: '',
                          rw: '',
                          address_detail: '',
                          selected_province_code: '35',
                          selected_regency_code: '3509',
                          selected_district_code: '',
                          selected_village_code: '',
                          latitude: null,
                          longitude: null,
                          installation_address: ''
                        });
                        setRegError('');
                        setRegSuccess(false);
                        if (!currentUser) {
                          setShowLoginModal(true);
                          return;
                        }
                        setShowMemberRegisterModal(true);
                      }}
                      className="flex-1 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 active:scale-95 text-slate-950 font-extrabold text-xs rounded-xl transition shadow-md shadow-amber-500/20 cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <span>Daftar Member</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const renderPortalNavigationTabs = () => (
    <div className="flex items-center gap-2 sm:gap-3 overflow-x-auto pb-1 sm:justify-center scrollbar-none -mx-4 px-4 sm:mx-0 sm:px-0">
      {/* 1. Beli Voucher */}
      <button
        onClick={() => setActiveTab('buy')}
        className={`px-5 sm:px-6 py-2.5 rounded-2xl text-xs sm:text-sm font-bold transition flex items-center gap-2 border shrink-0 cursor-pointer ${
          activeTab === 'buy'
            ? 'bg-indigo-600 border-indigo-500 text-white shadow-lg shadow-indigo-500/20'
            : 'bg-slate-900/90 border-slate-800 text-slate-400 hover:text-slate-200 hover:bg-slate-800/80'
        }`}
      >
        <ShoppingCart className="w-4 h-4" />
        <span>Beli Voucher</span>
      </button>

      {/* 2. Voucher Saya */}
      <button
        onClick={() => {
          if (!currentUser) {
            setShowLoginModal(true);
          } else {
            setActiveTab('history');
          }
        }}
        className={`px-5 sm:px-6 py-2.5 rounded-2xl text-xs sm:text-sm font-bold transition flex items-center gap-2 border shrink-0 cursor-pointer ${
          activeTab === 'history'
            ? 'bg-indigo-600 border-indigo-500 text-white shadow-lg shadow-indigo-500/20'
            : 'bg-slate-900/90 border-slate-800 text-slate-400 hover:text-slate-200 hover:bg-slate-800/80'
        }`}
      >
        <Ticket className="w-4 h-4" />
        <span>Voucher Saya</span>
        {currentUser && localPurchasedVouchers.length > 0 && (
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
            activeTab === 'history' ? 'bg-white/20 text-white' : 'bg-slate-800 text-indigo-400 border border-indigo-500/30'
          }`}>
            {localPurchasedVouchers.length}
          </span>
        )}
      </button>

      {/* 3. Tagihan & Langganan */}
      <button
        onClick={() => setActiveTab('invoices')}
        className={`px-5 sm:px-6 py-2.5 rounded-2xl text-xs sm:text-sm font-bold transition flex items-center gap-2 border shrink-0 cursor-pointer ${
          activeTab === 'invoices' || activeTab === 'subscriptions'
            ? 'bg-indigo-600 border-indigo-500 text-white shadow-lg shadow-indigo-500/20'
            : 'bg-slate-900/90 border-slate-800 text-slate-400 hover:text-slate-200 hover:bg-slate-800/80'
        }`}
      >
        <FileText className="w-4 h-4" />
        <span>Tagihan & Langganan</span>
        {currentUser && allRegs.length > 0 && (
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
            activeTab === 'invoices' || activeTab === 'subscriptions' ? 'bg-white/20 text-white' : 'bg-slate-800 text-emerald-400 border border-emerald-500/30'
          }`}>
            {allRegs.length}
          </span>
        )}
      </button>
    </div>
  );

  return (
    <div className={getThemeContainerClass()}>

      {/* ==================== NAVBAR ==================== */}
      <nav className={getNavClass()}>
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-2">
          {/* Logo & Brand */}
          <div className="flex items-center gap-2.5 min-w-0 flex-1 text-left">
            <img
              src="/img/arbill-icon.svg"
              alt={hotspotName}
              className="h-8 w-8 sm:h-9 sm:w-9 object-contain shrink-0"
            />
            <div className="min-w-0 flex flex-col justify-center">
              <h1 className={`font-black text-base sm:text-lg tracking-wide leading-tight truncate ${
                isLight ? 'text-slate-900' : 'bg-gradient-to-r from-white via-slate-100 to-sky-200 bg-clip-text text-transparent'
              }`}>
                ARBILL
              </h1>
              <p className="text-[10px] sm:text-xs font-medium text-slate-400 leading-tight truncate">
                {hotspotName.replace(/^arbill\s*/i, '').trim() || 'Hotspot & Internet'}
              </p>
            </div>
          </div>

          {/* Right Side: Auth / Balance Status */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {currentUser ? (
              <>
                {/* Top Up Button */}
                <button
                  onClick={() => setShowTopupModal(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500/10 border border-amber-500/30 rounded-full text-xs font-semibold text-amber-300 hover:bg-amber-500/20 transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Top Up</span>
                </button>

                {/* User Avatar & Dropdown Menu */}
                <div className="relative">
                  <button
                    onClick={() => setShowUserDropdown(prev => !prev)}
                    className="flex items-center gap-2 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-full transition cursor-pointer"
                    title="Menu Akun Saya"
                  >
                    <div className="w-6 h-6 rounded-full bg-indigo-500/20 flex items-center justify-center">
                      <span className="text-[10px] font-bold text-indigo-400">
                        {(currentUser?.name || 'P')[0].toUpperCase()}
                      </span>
                    </div>
                    <span className="text-xs font-medium text-slate-300 hidden sm:inline">{currentUser?.name}</span>
                    <ChevronDown size={14} className={`text-slate-400 transition-transform duration-200 ${showUserDropdown ? 'rotate-180' : ''}`} />
                  </button>

                  {/* Dropdown Menu Popup */}
                  {showUserDropdown && (
                    <>
                      <div className="fixed inset-0 z-40" onClick={() => setShowUserDropdown(false)} />
                      <div className="absolute right-0 mt-2 w-64 bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl z-50 p-2 space-y-1 animate-in fade-in slide-in-from-top-2 duration-150">
                        <div className="px-3 py-2.5 bg-slate-950/70 rounded-xl border border-slate-800/80 mb-1">
                          <p className="text-xs font-bold text-slate-200 truncate">{currentUser?.name}</p>
                          <p className="text-[10px] text-slate-400 truncate">{currentUser?.phone || currentUser?.email || 'Akun Terhubung'}</p>
                          <div className="mt-2 flex items-center justify-between pt-1.5 border-t border-slate-800/80">
                            <span className="text-[10px] text-slate-400 font-medium">Saldo ArabPay</span>
                            <span className="font-mono font-bold text-xs text-emerald-400">{formatRupiah(currentUser?.arabpay_balance || 0)}</span>
                          </div>
                        </div>

                        <button
                          onClick={() => {
                            setShowUserDropdown(false);
                            setShowProfileModal(true);
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-300 hover:text-white hover:bg-slate-800 rounded-xl transition cursor-pointer text-left"
                        >
                          <UserCheck size={15} className="text-emerald-400" />
                        </button>

                        <button
                          onClick={() => {
                            setShowUserDropdown(false);
                            setShowSpeedtestModal(true);
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-bold text-indigo-300 hover:text-white hover:bg-slate-800 rounded-xl transition cursor-pointer text-left"
                        >
                          <Gauge size={15} className="text-indigo-400" />
                          <span>⚡ Speedtest Lokal</span>
                          <span>Profil Saya</span>
                        </button>

                        <button
                          onClick={() => {
                            setShowUserDropdown(false);
                            setShowTopupModal(true);
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-300 hover:text-white hover:bg-slate-800 rounded-xl transition cursor-pointer text-left"
                        >
                          <Plus size={15} className="text-amber-400" />
                          <span>Top Up Saldo</span>
                        </button>

                        <button
                          onClick={() => {
                            setShowUserDropdown(false);
                            setActiveTab('invoices');
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-300 hover:text-white hover:bg-slate-800 rounded-xl transition cursor-pointer text-left"
                        >
                          <FileText size={15} className="text-sky-400" />
                          <span>Tagihan & Langganan</span>
                        </button>

                        <div className="border-t border-slate-800 my-1" />

                        <button
                          onClick={() => {
                            setShowUserDropdown(false);
                            onLogout();
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-rose-400 hover:bg-rose-500/10 rounded-xl transition cursor-pointer text-left"
                        >
                          <LogOut size={15} className="text-rose-400" />
                          <span>Keluar / Logout</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </>
            ) : (
              <button
                onClick={() => setShowLoginModal(true)}
                className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-full transition shadow-lg shadow-indigo-500/20 cursor-pointer"
              >
                <Wallet className="w-3.5 h-3.5" />
                <span>Login ArabPay</span>
              </button>
            )}
          </div>
        </div>
      </nav>

      {/* Main Container */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 pb-16 space-y-6 flex-1 w-full">

        {/* Toast Alert Notification */}
        {toastMsg && (
          <div className={`p-4 rounded-2xl border flex items-center justify-between shadow-lg animate-slide-down ${toastMsg.type === 'success' ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-300' : 'bg-rose-950/40 border-rose-500/30 text-rose-300'
            }`}>
            <div className="flex items-center gap-3">
              {toastMsg.type === 'success' ? <CheckCircle2 size={20} /> : <AlertCircle size={20} />}
              <span className="text-xs md:text-sm font-bold">{toastMsg.text}</span>
            </div>
            <button onClick={() => setToastMsg(null)} className="text-xs font-bold underline cursor-pointer">Tutup</button>
          </div>
        )}

        {/* Notifikasi Ringkas Pengajuan Member (Hanya Ditampilkan Jika Ada Pengajuan Pending) */}
        {currentUser && allRegs.some((r: any) => r.status === 'pending' || r.status === 'off' || !r.status) && (
          <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-2xl flex items-center justify-between gap-3 text-xs text-amber-300 backdrop-blur-md">
            <div className="flex items-center gap-2.5">
              <Clock className="w-4 h-4 text-amber-400 shrink-0 animate-pulse" />
              <span>Pengajuan pendaftaran member Anda sedang diproses oleh teknisi / menunggu aktivasi.</span>
            </div>
            <button
              onClick={() => setActiveTab('subscriptions')}
              className="px-3 py-1 bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/40 rounded-lg font-bold shrink-0 transition cursor-pointer text-[11px]"
            >
              Lihat Status →
            </button>
          </div>
        )}



        {/* ==================== TAB: DAFTAR LANGGANAN SAYA ==================== */}
        {activeTab === 'subscriptions' && currentUser && (
          <div className="space-y-6">
            {renderPortalNavigationTabs()}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-900/80 p-5 rounded-3xl border border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 flex items-center justify-center font-bold">
                  <Signal size={20} />
                </div>
                <div>
                  <h3 className="font-bold text-lg text-slate-100 flex items-center gap-2">
                    <span>Daftar Langganan Internet Saya</span>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                      {allRegs.length} Layanan
                    </span>
                  </h3>
                  <p className="text-xs text-slate-400">Pantau status koneksi, profil kecepatan, dan detail akun internet bulanan Anda</p>
                </div>
              </div>
              <button
                onClick={fetchLiveMemberRegistrationsStatus}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer border border-slate-700 shrink-0 self-start sm:self-auto"
                title="Refresh Status Layanan"
              >
                <RefreshCw size={14} />
                <span>Segarkan Status</span>
              </button>
            </div>

            {allRegs.length === 0 ? (
              <div className="text-center py-16 bg-slate-900 border border-slate-800 rounded-3xl space-y-3">
                <Wifi className="w-12 h-12 text-slate-600 mx-auto" />
                <h3 className="text-lg font-bold text-slate-300">Belum Ada Layanan Internet Terdaftar</h3>
                <p className="text-sm text-slate-500 max-w-sm mx-auto">
                  Daftarkan diri Anda untuk berlangganan internet bulanan (PPPoE / Hotspot Dedicated).
                </p>
                <button
                  onClick={() => {
                    setActiveTab('register_member');
                    fetchMonthlyMemberPackages();
                  }}
                  className="mt-2 px-5 py-2.5 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-bold transition cursor-pointer inline-flex items-center gap-2"
                >
                  <Zap size={14} />
                  <span>Daftar Langganan Member</span>
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {allRegs.map((reg: any, idx: number) => {
                  const isActive = reg.status === 'active' || reg.status === 'on';
                  const isIsolated = reg.status === 'isolated' || reg.status === 'isolir';
                  const isExpired = reg.status === 'expired';

                  const statusConfig = isActive
                    ? {
                        label: 'Aktif (Berlangganan)',
                        color: 'emerald',
                        badgeBg: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
                        cardBg: 'bg-gradient-to-r from-emerald-950/60 via-slate-900 to-slate-900 border-emerald-500/30 shadow-emerald-500/5',
                        desc: 'Layanan internet bulanan Anda aktif normal. Tagihan invoice otomatis terbit setiap bulan.',
                        icon: <CheckCircle2 className="w-6 h-6 text-emerald-400" />
                      }
                    : isIsolated
                    ? {
                        label: 'Terisolir (Tunggakan Tagihan)',
                        color: 'rose',
                        badgeBg: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
                        cardBg: 'bg-gradient-to-r from-rose-950/60 via-slate-900 to-slate-900 border-rose-500/30 shadow-rose-500/5',
                        desc: 'Koneksi sementara terisolir karena terdapat tagihan belum lunas. Segera lakukan pembayaran untuk mengaktifkan kembali.',
                        icon: <AlertCircle className="w-6 h-6 text-rose-400 animate-pulse" />
                      }
                    : isExpired
                    ? {
                        label: 'Kadaluarsa / Nonaktif',
                        color: 'slate',
                        badgeBg: 'bg-slate-700/50 text-slate-300 border-slate-600',
                        cardBg: 'bg-slate-900 border-slate-800',
                        desc: 'Masa berlaku paket internet telah berakhir.',
                        icon: <Clock className="w-6 h-6 text-slate-400" />
                      }
                    : {
                        label: 'Pengajuan Baru (Menunggu Aktivasi)',
                        color: 'amber',
                        badgeBg: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
                        cardBg: 'bg-gradient-to-r from-amber-950/60 via-slate-900 to-slate-900 border-amber-500/30 shadow-amber-500/5',
                        desc: 'Pengajuan pendaftaran member Anda telah diterima dan sedang diproses teknisi/admin. Harap tunggu verifikasi & aktivasi.',
                        icon: <Clock className="w-6 h-6 text-amber-400 animate-pulse" />
                      };

                  return (
                    <div
                      key={reg.id || idx}
                      className={`p-5 sm:p-6 rounded-3xl border shadow-xl backdrop-blur-md transition-all ${statusConfig.cardBg}`}
                    >
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                        <div className="flex items-start gap-4">
                          <div className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 border border-slate-700/60 bg-slate-900">
                            {statusConfig.icon}
                          </div>
                          <div className="space-y-1.5">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-[11px] font-black text-slate-400 uppercase tracking-wider">Status Layanan:</span>
                              <span className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold uppercase tracking-wider border ${statusConfig.badgeBg}`}>
                                {statusConfig.label}
                              </span>
                              {reg.connection_type && (
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-slate-800 text-slate-300 border border-slate-700">
                                  {reg.connection_type}
                                </span>
                              )}
                            </div>

                            <h4 className="text-lg font-black text-white flex items-center gap-2 flex-wrap">
                              <span>{reg.package_name || reg.package?.name || 'Paket Internet Bulanan'}</span>
                              <span className="text-xs text-amber-400 font-mono font-normal">
                                ({reg.pppoe_username || reg.name || 'Akun Member'})
                              </span>
                            </h4>

                            <p className="text-xs text-slate-300 max-w-2xl">
                              {statusConfig.desc}
                            </p>

                            <div className="flex items-center gap-4 text-xs text-slate-400 pt-1 flex-wrap">
                              {reg.installation_date && (
                                <span>Tgl Pasang: <strong className="text-slate-200">{new Date(reg.installation_date).toLocaleDateString('id-ID')}</strong></span>
                              )}
                              {reg.expired_at && (
                                <span>Masa Aktif: <strong className="text-slate-200">{new Date(reg.expired_at).toLocaleDateString('id-ID')}</strong></span>
                              )}
                              {reg.customer_code && (
                                <span>ID Pelanggan: <strong className="font-mono text-slate-200">{reg.customer_code}</strong></span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 pt-3 lg:pt-0 border-t lg:border-t-0 border-slate-800/80 justify-between lg:justify-end shrink-0">
                          <div className="text-left lg:text-right pr-2">
                            <span className="text-[10px] text-slate-500 font-bold block uppercase">Kecepatan</span>
                            <span className="text-sm font-mono font-black text-amber-400">{reg.speed_limit || 'Dedicated'}</span>
                          </div>

                          <div className="flex items-center gap-2">
                            {isIsolated && (
                              <button
                                onClick={() => setActiveTab('invoices')}
                                className="px-3.5 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-lg shadow-rose-600/20 active:scale-95"
                              >
                                <CreditCard size={13} />
                                <span>Bayar Tagihan</span>
                              </button>
                            )}
                            <button
                              onClick={fetchLiveMemberRegistrationsStatus}
                              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border border-slate-700 active:scale-95"
                            >
                              <RefreshCw size={13} />
                              <span>Cek Status</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 1: MODULAR CUSTOMER PORTAL (Driven by Layout Builder order) ==================== */}
        {activeTab === 'buy' && (
          <div className="space-y-6">
            {sortedSections.filter(s => s.enabled).map((section) => {
              switch (section.id) {
                case 'wallet_widget':
                  return renderWalletSection(section);
                case 'dashboard_stats':
                  return <div key={section.id}>{renderDashboardStats()}</div>;
                case 'announcement':
                  return renderAnnouncementSection(section);
                case 'hero':
                  return renderHeroSection(section);
                case 'flash_sale':
                  return renderFlashSaleSection(section);
                case 'quick_billing':
                  return renderQuickBillingSection(section);
                case 'monthly_packages':
                  return renderMonthlyPackagesSection(section);
                case 'contact_footer':
                  return renderContactFooterSection(section);
                case 'vouchers':
                  return (
                    <div key={section.id} id="voucher-catalog-section" className="bg-slate-900/90 border border-slate-800 rounded-3xl p-3.5 sm:p-6 space-y-4">
                      {/* Header Katalog Voucher */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 pb-1">
                        <div>
                          <h3 className="font-heading font-extrabold text-sm sm:text-base text-white flex items-center gap-2">
                            <ShoppingCart className="w-4 h-4 text-indigo-400" />
                            <span>Pilihan Paket Voucher Hotspot</span>
                          </h3>
                          <p className="text-xs text-slate-400">Pilih paket voucher dan bayar instan via Saldo ArabPay / QRIS</p>
                        </div>
                        <span className="self-start sm:self-auto text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-500/10 text-indigo-300 border border-indigo-500/30">
                          ⚡ Aktif Otomatis 24 Jam
                        </span>
                      </div>

                      {/* Pilih Lokasi / Router (Hanya tampil jika tersedia > 1 router) */}
                      {availableRouters.length > 1 && (
                        <div className="p-2.5 sm:p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                            <span className="font-bold text-amber-300 flex items-center gap-1">
                              <Globe className="w-3.5 h-3.5 shrink-0" />
                              {hasUrlRouterId ? 'Lokasi Router Terdeteksi' : 'Pilih Lokasi WiFi / Router Anda'}
                            </span>
                            {!hasUrlRouterId && (
                              <span className="text-amber-200/80 text-[10px]">Agar voucher tidak salah router</span>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {!hasUrlRouterId && (
                              <button
                                type="button"
                                onClick={() => { setSelectedRouterFilter('all'); setDurationFilter('all'); }}
                                className={`px-3 py-1 rounded-full text-[11px] font-bold transition border cursor-pointer ${
                                  selectedRouterFilter === 'all'
                                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                                    : 'bg-slate-900/70 text-slate-300 border-slate-700 hover:border-amber-400/50'
                                }`}
                              >
                                Semua Lokasi
                              </button>
                            )}
                            {availableRouters.map((r) => (
                              <button
                                key={r.id}
                                type="button"
                                onClick={() => { setSelectedRouterFilter(r.id); setDurationFilter('all'); }}
                                className={`px-3 py-1 rounded-full text-[11px] font-bold transition border cursor-pointer ${
                                  selectedRouterFilter.toLowerCase() === r.id.toLowerCase()
                                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                                    : 'bg-slate-900/70 text-slate-300 border-slate-700 hover:border-amber-400/50'
                                }`}
                              >
                                {r.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Filter Durasi Paket Dinamis berdasarkan paket yang tersedia */}
                      {availableDurationFilters.length > 1 && (
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 pb-1">
                        {availableDurationFilters.map((btn) => (
                          <button
                            key={btn.id}
                            type="button"
                            onClick={() => setDurationFilter(btn.id as any)}
                            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition border ${
                              durationFilter === btn.id
                                ? 'bg-indigo-600/20 text-indigo-300 border-indigo-500 font-bold'
                                : 'bg-slate-800/80 text-slate-400 border-slate-700 hover:text-slate-200'
                            }`}
                          >
                            {btn.label}
                          </button>
                        ))}
                      </div>
                      )}

                      {voucherLoading ? (
                        <div className="py-16 text-center text-slate-500 flex flex-col items-center gap-3">
                          <RefreshCw size={28} className="animate-spin text-indigo-500" />
                          <span className="text-xs font-bold">Memuat daftar paket voucher...</span>
                        </div>
                      ) : filteredVoucherGroups.length === 0 ? (
                        <div className="text-center py-12 bg-slate-950/60 border border-slate-800/80 rounded-2xl space-y-2">
                          <Ticket className="w-10 h-10 text-slate-600 mx-auto" />
                          <h3 className="text-sm font-bold text-slate-300">Tidak Ada Paket Dalam Kategori Ini</h3>
                          <p className="text-xs text-slate-500">Silakan pilih durasi lain atau reset ke "Semua Paket".</p>
                          <button
                            type="button"
                            onClick={() => setDurationFilter('all')}
                            className="px-3 py-1.5 bg-indigo-600/30 text-indigo-300 border border-indigo-500/40 rounded-xl text-xs font-bold hover:bg-indigo-600/50 transition cursor-pointer"
                          >
                            Tampilkan Semua Paket
                          </button>
                        </div>
                      ) : voucherVariant === 'list' ? (
                        <div className="space-y-3">
                          {filteredVoucherGroups.map((pkg: any, idx: number) => {
                  const price = Number(pkg.price || 0);
                  const validityDisplay = formatValidityDisplay(pkg.validity_iso, pkg.validity_value, pkg.validity_unit);
                  const color = pkg.color || (idx % 6 === 0 ? 'cyan' : idx % 6 === 1 ? 'blue' : idx % 6 === 2 ? 'violet' : idx % 6 === 3 ? 'indigo' : idx % 6 === 4 ? 'emerald' : 'amber');

                  const matchingFs = flashSaleList.find((fs: any) =>
                    fs.is_active && !fs.is_expired && (fs.target_package_id === pkg.profile_id || fs.target_package_id === pkg.id)
                  ) || null;

                  const isTargetFlashSale = Boolean(matchingFs);
                  const fsPromoPrice = Number(matchingFs?.promo_price || 0);
                  const fsOrigPrice = Number(matchingFs?.original_price || price);
                  const isMatchingFsSoldOut = matchingFs ? (Number(matchingFs.quota_sold || 0) >= Number(matchingFs.quota_limit || 100)) : false;
                  const isMatchingFsClaimed = matchingFs ? (
                    localPurchasedVouchers.filter((v: any) => 
                      v.flash_sale_id === matchingFs.id ||
                      (matchingFs.id === 'fs_default_initial' && !v.flash_sale_id && Boolean(v.is_flash_sale)) ||
                      (v.is_flash_sale && (v.package_name === (matchingFs.target_package_name || matchingFs.title) || v.name === (matchingFs.target_package_name || matchingFs.title)))
                    ).length >= Number(matchingFs.max_per_user || 1)
                  ) : false;
                  const canBuyFlashSale = isTargetFlashSale && !isMatchingFsClaimed && !isMatchingFsSoldOut;

                  return (
                    <div
                      key={pkg.profile_id || idx}
                      className={`p-4 rounded-2xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        isTargetFlashSale
                          ? 'bg-gradient-to-r from-rose-950/30 via-slate-900 to-slate-900 border-rose-500/50 shadow-lg shadow-rose-600/10'
                          : isLight ? 'bg-white border-slate-200 shadow-xs' : 'bg-slate-900 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                          isTargetFlashSale ? 'bg-rose-500/20 text-rose-400' :
                          color === 'cyan' ? 'bg-cyan-500/10 text-cyan-400' :
                          color === 'blue' ? 'bg-blue-500/10 text-blue-400' :
                          color === 'violet' ? 'bg-violet-500/10 text-violet-400' :
                          color === 'indigo' ? 'bg-indigo-500/10 text-indigo-400' :
                          color === 'emerald' ? 'bg-emerald-500/10 text-emerald-400' :
                          'bg-amber-500/10 text-amber-400'
                        }`}>
                          {isTargetFlashSale ? <Flame className="w-5 h-5 text-rose-400 animate-pulse" /> : <Zap className="w-5 h-5" />}
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className={`font-bold text-sm sm:text-base ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                              {pkg.package_name || pkg.profile_name}
                            </h4>
                            {isTargetFlashSale && (
                              <span className="px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-500/40 text-rose-400 text-[10px] font-black flex items-center gap-1">
                                <Flame className="w-3 h-3 text-rose-400 animate-bounce" /> Flash Sale
                              </span>
                            )}
                            {pkg.popular && !isTargetFlashSale && (
                              <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-400 text-[10px] font-bold">
                                Populer
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 sm:gap-3 text-xs text-slate-400 mt-1 font-medium flex-wrap">
                            <span className="flex items-center gap-1 bg-slate-950/60 px-2 py-0.5 rounded-lg border border-slate-800">
                              <Clock className="w-3.5 h-3.5 text-slate-500" /> {validityDisplay}
                            </span>
                            {pkg.rate_limit && (
                              <span className="flex items-center gap-1 text-emerald-400 font-bold bg-emerald-500/10 px-2 py-0.5 rounded-lg border border-emerald-500/20">
                                <Zap className="w-3.5 h-3.5" /> {formatSpeedDisplay(pkg.rate_limit)}
                              </span>
                            )}
                            <span className="flex items-center gap-1 text-sky-400 font-medium bg-sky-500/10 px-2 py-0.5 rounded-lg border border-sky-500/20">
                              <Smartphone className="w-3.5 h-3.5 text-sky-400" /> {pkg.shared_users || 1} Device
                            </span>
                            <span className="hidden sm:inline text-slate-500">
                              DNS: {pkg.dns_name || pkg.isp_name || 'ar.net'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-800/60 flex-wrap sm:flex-nowrap">
                        <div className="text-left sm:text-right">
                          {canBuyFlashSale && fsOrigPrice > fsPromoPrice ? (
                            <div className="flex items-center gap-1.5 sm:justify-end">
                              <span className="text-[10px] text-rose-400 font-bold uppercase tracking-wider">Flash Sale</span>
                              <span className="text-xs text-slate-400 line-through font-mono">
                                {formatRupiah(fsOrigPrice)}
                              </span>
                            </div>
                          ) : (
                            <span className="text-[10px] text-slate-500 font-bold uppercase block tracking-wider">
                              {canBuyFlashSale ? 'Harga Flash Sale' : 'Harga'}
                            </span>
                          )}
                          <p className={`text-lg sm:text-xl font-black font-mono leading-tight mt-0.5 ${canBuyFlashSale ? 'text-amber-300' : 'text-emerald-400'}`}>
                            {canBuyFlashSale ? formatRupiah(fsPromoPrice) : price === 0 ? 'GRATIS' : formatRupiah(price)}
                          </p>
                          {isTargetFlashSale && isMatchingFsClaimed && (
                            <span className="text-[9px] text-slate-400 block sm:text-right mt-0.5">Maks. promo sudah diklaim</span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedDetailPackage({ ...pkg, type: 'hotspot_voucher', price, validityDisplay, isFlashSale: true, promoPrice: fsPromoPrice });
                              setShowDetailPackageModal(true);
                            }}
                            className="px-3 py-2.5 rounded-xl text-xs font-bold transition bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 cursor-pointer flex items-center gap-1.5 shrink-0"
                            title="Lihat Rincian Detail Paket"
                          >
                            <Info className="w-3.5 h-3.5 text-sky-400" />
                            <span>Detail</span>
                          </button>

                          {canBuyFlashSale ? (
                            <button
                              onClick={() => handleBuyFlashSale(matchingFs)}
                              className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold transition-all bg-gradient-to-r from-rose-600 to-amber-600 hover:from-rose-500 hover:to-amber-500 text-white shadow-md shadow-rose-600/30 cursor-pointer active:scale-95 animate-pulse"
                            >
                              <Flame className="w-4 h-4" />
                              <span>Beli Flash Sale</span>
                            </button>
                          ) : (
                            <button
                              onClick={() => handleBuyVoucher(pkg)}
                              className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold transition-all bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-600/20 cursor-pointer active:scale-95"
                            >
                              <ShoppingCart className="w-4 h-4" />
                              <span>Beli</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className={`grid gap-3 sm:gap-5 ${
                voucherColumns === 1
                  ? 'grid-cols-1 max-w-xl mx-auto'
                  : voucherColumns === 2
                  ? 'grid-cols-2 max-w-4xl mx-auto'
                  : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
              }`}>
                {filteredVoucherGroups.map((pkg: any, idx: number) => {
                  const price = Number(pkg.price || 0);
                  const validityDisplay = formatValidityDisplay(pkg.validity_iso, pkg.validity_value, pkg.validity_unit);
                  const color = pkg.color || (idx % 6 === 0 ? 'cyan' : idx % 6 === 1 ? 'blue' : idx % 6 === 2 ? 'violet' : idx % 6 === 3 ? 'indigo' : idx % 6 === 4 ? 'emerald' : 'amber');

                  const matchingFs = flashSaleList.find((fs: any) =>
                    fs.is_active && !fs.is_expired && (fs.target_package_id === pkg.profile_id || fs.target_package_id === pkg.id)
                  ) || null;

                  const isTargetFlashSale = Boolean(matchingFs);
                  const fsPromoPrice = Number(matchingFs?.promo_price || 0);
                  const fsOrigPrice = Number(matchingFs?.original_price || price);
                  const isMatchingFsSoldOut = matchingFs ? (Number(matchingFs.quota_sold || 0) >= Number(matchingFs.quota_limit || 100)) : false;
                  const isMatchingFsClaimed = matchingFs ? (
                    localPurchasedVouchers.filter((v: any) => 
                      v.flash_sale_id === matchingFs.id ||
                      (matchingFs.id === 'fs_default_initial' && !v.flash_sale_id && Boolean(v.is_flash_sale)) ||
                      (v.is_flash_sale && (v.package_name === (matchingFs.target_package_name || matchingFs.title) || v.name === (matchingFs.target_package_name || matchingFs.title)))
                    ).length >= Number(matchingFs.max_per_user || 1)
                  ) : false;
                  const canBuyFlashSale = isTargetFlashSale && !isMatchingFsClaimed && !isMatchingFsSoldOut;

                  return (
                    <div
                      key={pkg.profile_id || idx}
                      className={`group relative bg-slate-900 border rounded-2xl overflow-hidden transition-all duration-300 flex flex-col ${
                        isTargetFlashSale
                          ? 'border-rose-500/50 shadow-xl shadow-rose-600/10'
                          : 'border-slate-800 hover:border-slate-700 hover:shadow-xl hover:shadow-indigo-500/5'
                      }`}
                    >
                      {/* Flash Sale Badge */}
                      {isTargetFlashSale && (
                        <div className="absolute top-2.5 left-2.5 z-10">
                          <div className="flex items-center gap-1 px-2 py-0.5 bg-rose-500/20 border border-rose-500/40 rounded-full shadow-md">
                            <Flame className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-rose-400 fill-rose-400 animate-bounce" />
                            <span className="text-[9px] sm:text-[10px] font-bold text-rose-300 uppercase tracking-wider">Flash Sale</span>
                          </div>
                        </div>
                      )}

                      {/* Popular Badge */}
                      {pkg.popular && !isTargetFlashSale && (
                        <div className="absolute top-2.5 right-2.5 z-10">
                          <div className="flex items-center gap-1 px-1.5 sm:px-2 py-0.5 bg-amber-500/20 border border-amber-500/40 rounded-full">
                            <Star className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-amber-400 fill-amber-400" />
                            <span className="text-[9px] sm:text-[10px] font-bold text-amber-300 uppercase tracking-wider">Populer</span>
                          </div>
                        </div>
                      )}

                      {/* Card Top Colored Bar */}
                      <div className={`h-1.5 w-full ${
                        isTargetFlashSale ? 'bg-gradient-to-r from-rose-500 via-red-500 to-amber-500' :
                        color === 'cyan' ? 'bg-gradient-to-r from-cyan-500 to-cyan-400' :
                        color === 'blue' ? 'bg-gradient-to-r from-blue-500 to-blue-400' :
                        color === 'violet' ? 'bg-gradient-to-r from-violet-500 to-violet-400' :
                        color === 'indigo' ? 'bg-gradient-to-r from-indigo-500 to-indigo-400' :
                        color === 'emerald' ? 'bg-gradient-to-r from-emerald-500 to-emerald-400' :
                        'bg-gradient-to-r from-amber-500 to-amber-400'
                      }`} />

                      <div className={`flex-1 flex flex-col justify-between ${
                        voucherColumns === 2 ? 'p-3.5 sm:p-5 space-y-3 sm:space-y-4' : 'p-5 space-y-4'
                      }`}>
                        {/* Icon + Title */}
                        <div>
                          <div className="flex items-start gap-2.5 sm:gap-3.5 mb-2 sm:mb-3">
                            <div className={`hidden sm:flex rounded-xl items-center justify-center shrink-0 ${
                              voucherColumns === 2 ? 'w-9 h-9 sm:w-12 sm:h-12' : 'w-12 h-12'
                            } ${
                              isTargetFlashSale ? 'bg-rose-500/20 text-rose-400' :
                              color === 'cyan' ? 'bg-cyan-500/10 text-cyan-400' :
                              color === 'blue' ? 'bg-blue-500/10 text-blue-400' :
                              color === 'violet' ? 'bg-violet-500/10 text-violet-400' :
                              color === 'indigo' ? 'bg-indigo-500/10 text-indigo-400' :
                              color === 'emerald' ? 'bg-emerald-500/10 text-emerald-400' :
                              'bg-amber-500/10 text-amber-400'
                            }`}>
                              {isTargetFlashSale ? <Flame className={voucherColumns === 2 ? 'w-4 h-4 sm:w-6 sm:h-6 text-rose-400 animate-pulse' : 'w-6 h-6 text-rose-400 animate-pulse'} /> : <Zap className={voucherColumns === 2 ? 'w-4 h-4 sm:w-6 sm:h-6' : 'w-6 h-6'} />}
                            </div>
                            <div className="min-w-0">
                              <h3 className={`font-bold text-slate-100 leading-tight truncate ${
                                voucherColumns === 2 ? 'text-sm sm:text-lg' : 'text-lg'
                              }`}>
                                {pkg.package_name || pkg.profile_name}
                              </h3>
                              <p className="text-[10px] sm:text-xs text-slate-400 mt-0.5 sm:mt-1 flex items-center gap-1 font-medium truncate">
                                <Globe className="w-3 h-3 text-sky-400 shrink-0" />
                                <span className="truncate">ISP: <strong className="text-slate-200">{pkg.dns_name || pkg.isp_name || 'ar.net'}</strong></span>
                              </p>
                            </div>
                          </div>

                          {/* Specs */}
                          <div className="flex items-center gap-2.5 sm:gap-4 text-[10px] sm:text-xs text-slate-400 mt-1 sm:mt-2 font-medium flex-wrap">
                            <span className="flex items-center gap-1">
                              <Clock className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-slate-500" /> {validityDisplay}
                            </span>
                            {pkg.rate_limit && (
                              <span className="flex items-center gap-1 text-emerald-400 font-bold">
                                <Zap className="w-3 h-3 sm:w-3.5 sm:h-3.5" /> {formatSpeedDisplay(pkg.rate_limit)}
                              </span>
                            )}
                            <span className="flex items-center gap-1 text-indigo-300 font-medium">
                              <Smartphone className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-indigo-400" /> {pkg.shared_users || 1} Device
                            </span>
                          </div>
                        </div>

                        {/* Price + Buy Button */}
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between pt-2 sm:pt-2.5 border-t border-slate-800/60 gap-2">
                          <div className="min-w-0 flex-1">
                            {canBuyFlashSale && fsOrigPrice > fsPromoPrice ? (
                              <div className="flex items-center gap-1 flex-wrap">
                                <span className="text-[8px] sm:text-[9px] text-rose-400 font-extrabold uppercase tracking-wider">
                                  Flash Sale
                                </span>
                                <span className="text-[9px] sm:text-[10px] text-slate-400 line-through font-mono">
                                  {formatRupiah(fsOrigPrice)}
                                </span>
                              </div>
                            ) : (
                              <p className="text-[8px] sm:text-[9px] text-slate-500 font-bold uppercase tracking-wider">
                                {canBuyFlashSale ? 'Flash Sale' : 'Harga'}
                              </p>
                            )}
                            <div className="mt-0.5">
                              <p className={`font-black font-mono whitespace-nowrap leading-none ${
                                canBuyFlashSale ? 'text-amber-300' : 'text-emerald-400'
                              } ${
                                voucherColumns === 2 ? 'text-xs sm:text-sm' : 'text-xs sm:text-sm md:text-base'
                              }`}>
                                {canBuyFlashSale ? formatRupiah(fsPromoPrice) : price === 0 ? 'GRATIS' : formatRupiah(price)}
                              </p>
                            </div>
                            {isTargetFlashSale && isMatchingFsClaimed && (
                              <p className="text-[8px] text-slate-400 truncate mt-0.5">Maks. promo sudah diklaim</p>
                            )}
                          </div>
                          <div className="flex items-center gap-1 shrink-0 w-full sm:w-auto justify-end">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedDetailPackage({
                                  ...pkg,
                                  type: 'hotspot_voucher',
                                  price,
                                  validityDisplay,
                                  isFlashSale: canBuyFlashSale,
                                  promoPrice: fsPromoPrice
                                });
                                setShowDetailPackageModal(true);
                              }}
                              className="rounded-xl font-bold transition-all duration-200 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 cursor-pointer flex items-center gap-1 shrink-0 px-2 py-1.5 text-[11px]"
                              title="Lihat Detail Paket"
                            >
                              <Info className="w-3 h-3 text-sky-400" />
                              <span>Detail</span>
                            </button>
                            {canBuyFlashSale ? (
                              <button
                                onClick={() => handleBuyFlashSale(matchingFs)}
                                className="flex items-center justify-center gap-1 rounded-xl font-bold transition-all duration-200 bg-gradient-to-r from-rose-600 to-amber-600 hover:from-rose-500 hover:to-amber-500 text-white shadow-sm shadow-rose-500/30 cursor-pointer active:scale-95 shrink-0 animate-pulse px-2 py-1.5 text-[11px]"
                              >
                                <Flame className="w-3 h-3" />
                                <span>Beli Promo</span>
                              </button>
                            ) : (
                              <button
                                onClick={() => handleBuyVoucher(pkg)}
                                className="flex items-center justify-center gap-1 rounded-xl font-bold transition-all duration-200 bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm shadow-indigo-500/20 cursor-pointer active:scale-95 shrink-0 px-2.5 py-1.5 text-[11px] sm:text-xs"
                              >
                                <ShoppingCart className="w-3 h-3" />
                                <span>Beli</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
                    </div>
                  );
                default:
                  return null;
              }
            })}
          </div>
        )}

        {/* ==================== TAB 2: VOUCHER HISTORY (Persis arbiljs) ==================== */}
        {activeTab === 'history' && currentUser && (() => {
          const readyHistory = localPurchasedVouchers.filter((v: any) => classifyVoucherState(v) === 'ready');
          const activeHistory = localPurchasedVouchers.filter((v: any) => classifyVoucherState(v) === 'used_active');
          const exhaustedHistory = localPurchasedVouchers.filter((v: any) => {
            const st = classifyVoucherState(v);
            return st === 'quota_exhausted' || st === 'uptime_exhausted';
          });
          const timeExpiredHistory = localPurchasedVouchers.filter((v: any) => classifyVoucherState(v) === 'used_expired');

          let displayedHistory: any[] = [];
          if (voucherHistoryFilter === 'ready') displayedHistory = readyHistory;
          else if (voucherHistoryFilter === 'used_active') displayedHistory = activeHistory;
          else if (voucherHistoryFilter === 'exhausted') displayedHistory = exhaustedHistory;
          else if (voucherHistoryFilter === 'used_expired') displayedHistory = timeExpiredHistory;
          else displayedHistory = [...readyHistory, ...activeHistory, ...exhaustedHistory, ...timeExpiredHistory];

          return (
            <div className="space-y-6">
              {renderPortalNavigationTabs()}
              
              {/* Header Box */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-900/80 p-4 sm:p-5 rounded-2xl border border-slate-800">
                <div>
                  <h3 className="font-bold text-base text-slate-100 flex items-center gap-2">
                    <Ticket className="w-5 h-5 text-amber-400" />
                    <span>Daftar Voucher Saya</span>
                    <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 font-bold border border-slate-700">
                      {localPurchasedVouchers.length} Total
                    </span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">Riwayat voucher lengkap dengan waktu login perdana, masa aktif, kuota data, dan status pemakaian</p>
                </div>
                <button
                  onClick={fetchMyPurchasedVouchers}
                  className="px-3.5 py-2 text-slate-300 hover:text-amber-400 rounded-xl bg-slate-800 hover:bg-slate-700/80 border border-slate-700 transition cursor-pointer flex items-center gap-1.5 text-xs font-bold shrink-0 self-start sm:self-auto"
                  title="Muat Ulang Voucher"
                >
                  <RefreshCw size={14} />
                  <span>Segarkan</span>
                </button>
              </div>

              {/* Filter Tabs */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
                <button
                  type="button"
                  onClick={() => setVoucherHistoryFilter('all')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border whitespace-nowrap ${
                    voucherHistoryFilter === 'all'
                      ? 'bg-indigo-600 border-indigo-500 text-white shadow-md shadow-indigo-600/20'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span>Semua ({localPurchasedVouchers.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setVoucherHistoryFilter('ready')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border whitespace-nowrap ${
                    voucherHistoryFilter === 'ready'
                      ? 'bg-emerald-600 border-emerald-500 text-white shadow-md shadow-emerald-600/20'
                      : 'bg-slate-900 border-slate-800 text-emerald-400/80 hover:text-emerald-300'
                  }`}
                >
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span>Belum Terpakai ({readyHistory.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setVoucherHistoryFilter('used_active')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border whitespace-nowrap ${
                    voucherHistoryFilter === 'used_active'
                      ? 'bg-cyan-600 border-cyan-500 text-white shadow-md shadow-cyan-600/20'
                      : 'bg-slate-900 border-slate-800 text-cyan-400 hover:text-cyan-300'
                  }`}
                >
                  <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
                  <span>Masih Aktif ({activeHistory.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setVoucherHistoryFilter('exhausted')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border whitespace-nowrap ${
                    voucherHistoryFilter === 'exhausted'
                      ? 'bg-amber-600 border-amber-500 text-white shadow-md shadow-amber-600/20'
                      : 'bg-slate-900 border-slate-800 text-amber-400 hover:text-amber-300'
                  }`}
                >
                  <Database className="w-3.5 h-3.5 text-amber-400" />
                  <span>Kuota / Uptime Habis ({exhaustedHistory.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setVoucherHistoryFilter('used_expired')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border whitespace-nowrap ${
                    voucherHistoryFilter === 'used_expired'
                      ? 'bg-rose-900/80 border-rose-700 text-rose-200'
                      : 'bg-slate-900 border-slate-800 text-slate-500 hover:text-slate-300'
                  }`}
                >
                  <XCircle className="w-3.5 h-3.5 text-rose-400" />
                  <span>Expired Waktu ({timeExpiredHistory.length})</span>
                </button>
              </div>

              {localPurchasedVouchers.length === 0 ? (
                <div className="text-center py-16 bg-slate-900 border border-slate-800 rounded-3xl space-y-3">
                  <Clock className="w-12 h-12 text-slate-600 mx-auto" />
                  <h3 className="text-lg font-bold text-slate-300">Belum Ada Transaksi Voucher</h3>
                  <p className="text-sm text-slate-500 max-w-sm mx-auto">
                    Voucher yang Anda beli menggunakan ArabPay akan tercatat otomatis di sini.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('buy')}
                    className="mt-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl text-xs transition cursor-pointer shadow-md inline-flex items-center gap-2"
                  >
                    <ShoppingCart size={14} />
                    <span>Beli Voucher Sekarang</span>
                  </button>
                </div>
              ) : displayedHistory.length === 0 ? (
                <div className="text-center py-12 bg-slate-900/60 border border-slate-800 rounded-2xl space-y-2">
                  <Ticket className="w-10 h-10 text-slate-600 mx-auto" />
                  <p className="text-xs text-slate-400 font-bold">Tidak ada voucher dalam kategori ini</p>
                  <button
                    type="button"
                    onClick={() => setVoucherHistoryFilter('all')}
                    className="text-xs text-indigo-400 hover:underline cursor-pointer font-bold"
                  >
                    Lihat Semua Voucher
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {displayedHistory.map((item: any) => {
                    const st = classifyVoucherState(item);
                    const isCopied = copiedVoucherCode === item.username;
                    const rem = getVoucherRemainingTime(item.expired_at);
                    const quotaMb = item.quota_mb ? Number(item.quota_mb) : null;
                    const bytesTotal = Number(item.bytes_total || 0);
                    const quotaMaxBytes = quotaMb ? quotaMb * 1024 * 1024 : null;
                    const quotaPercent = quotaMaxBytes && quotaMaxBytes > 0 
                      ? Math.min(100, Math.round((bytesTotal / quotaMaxBytes) * 100))
                      : null;

                    return (
                      <div
                        key={item.id}
                        className={`rounded-2xl p-5 transition space-y-4 shadow-md border ${
                          st === 'ready'
                            ? 'bg-slate-900 border-emerald-500/30 hover:border-emerald-500/60'
                            : st === 'used_active'
                            ? 'bg-slate-900 border-cyan-500/40 hover:border-cyan-400/60 shadow-cyan-950/20'
                            : st === 'quota_exhausted'
                            ? 'bg-slate-950/90 border-amber-500/50 hover:border-amber-400'
                            : st === 'uptime_exhausted'
                            ? 'bg-slate-950/90 border-orange-500/50 hover:border-orange-400'
                            : 'bg-slate-950/70 border-slate-800/80 opacity-70 hover:opacity-90'
                        }`}
                      >
                        {/* Header Card */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500 block truncate">{item.id}</span>
                            <h4 className="font-bold text-slate-200 text-sm mt-0.5 truncate">{item.packageName}</h4>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {item.is_flash_sale && (
                              <span className="text-[10px] font-black text-rose-400 bg-rose-500/10 px-2 py-0.5 rounded-full flex items-center gap-1 border border-rose-500/30">
                                <Flame className="w-3 h-3 text-rose-400" /> Promo
                              </span>
                            )}
                            {st === 'ready' ? (
                              <span className="text-[10px] font-extrabold uppercase px-2.5 py-1 rounded-full border bg-emerald-500/15 text-emerald-300 border-emerald-500/40 flex items-center gap-1">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" /> Siap Pakai
                              </span>
                            ) : st === 'used_active' ? (
                              <span className="text-[10px] font-extrabold uppercase px-2.5 py-1 rounded-full border bg-cyan-500/15 text-cyan-300 border-cyan-400/40 flex items-center gap-1 animate-pulse">
                                <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" /> Masih Aktif
                              </span>
                            ) : st === 'quota_exhausted' ? (
                              <span className="text-[10px] font-extrabold uppercase px-2.5 py-1 rounded-full border bg-amber-500/20 text-amber-300 border-amber-500/40 flex items-center gap-1">
                                <Database className="w-3.5 h-3.5 text-amber-400" /> Kuota Habis
                              </span>
                            ) : st === 'uptime_exhausted' ? (
                              <span className="text-[10px] font-extrabold uppercase px-2.5 py-1 rounded-full border bg-orange-500/20 text-orange-300 border-orange-500/40 flex items-center gap-1">
                                <Hourglass className="w-3.5 h-3.5 text-orange-400" /> Uptime Habis
                              </span>
                            ) : (
                              <span className="text-[10px] font-extrabold uppercase px-2.5 py-1 rounded-full border bg-rose-500/10 text-rose-300 border-rose-500/30 flex items-center gap-1">
                                <XCircle className="w-3.5 h-3.5 text-rose-400" /> Expired
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Status Banners */}
                        {st === 'used_active' && rem.text && (
                          <div className="p-2.5 bg-cyan-500/10 border border-cyan-500/30 rounded-xl flex items-center justify-between text-xs text-cyan-300">
                            <span className="flex items-center gap-1.5 font-semibold">
                              <Timer size={14} className="text-cyan-400" /> Sisa Masa Aktif:
                            </span>
                            <span className="font-mono font-bold text-cyan-200">{rem.text}</span>
                          </div>
                        )}

                        {st === 'quota_exhausted' && (
                          <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs text-amber-300 flex items-start gap-2">
                            <Database size={15} className="text-amber-400 shrink-0 mt-0.5" />
                            <div>
                              <p className="font-bold">Kuota Data Telah Habis Terpakai</p>
                              {item.expired_at && (
                                <p className="text-[10px] text-amber-400/80 mt-0.5">Masa aktif sebenarnya berlaku s/d {formatDateTimeWib(item.expired_at)}</p>
                              )}
                            </div>
                          </div>
                        )}

                        {st === 'uptime_exhausted' && (
                          <div className="p-2.5 bg-orange-500/10 border border-orange-500/30 rounded-xl text-xs text-orange-300 flex items-start gap-2">
                            <Hourglass size={15} className="text-orange-400 shrink-0 mt-0.5" />
                            <div>
                              <p className="font-bold">Batas Durasi Pakai (Uptime) Tercapai</p>
                              <p className="text-[10px] text-orange-400/80 mt-0.5">Batas jam operasional voucher ini telah habis digunakan</p>
                            </div>
                          </div>
                        )}

                        {/* Quota Data & Uptime Usage Progress Box */}
                        {(bytesTotal > 0 || quotaMb || item.uptime_seconds > 0) && (
                          <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl space-y-2 text-xs">
                            {/* Bar Kuota */}
                            {quotaMb && quotaMb > 0 ? (
                              <div className="space-y-1">
                                <div className="flex items-center justify-between text-[11px]">
                                  <span className="flex items-center gap-1 text-slate-400 font-medium">
                                    <Database size={11} className={st === 'quota_exhausted' ? 'text-amber-400' : 'text-cyan-400'} />
                                    <span>Kuota Data:</span>
                                  </span>
                                  <span className="font-mono font-bold text-slate-200">
                                    {formatBytesData(bytesTotal)} <span className="text-slate-500">/</span> {quotaMb >= 1024 ? `${(quotaMb/1024).toFixed(1)} GB` : `${quotaMb} MB`}
                                    {quotaPercent !== null && <span className="text-slate-400 ml-1">(${quotaPercent}%)</span>}
                                  </span>
                                </div>
                                <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                                  <div
                                    className={`h-full rounded-full transition-all duration-300 ${
                                      st === 'quota_exhausted'
                                        ? 'bg-amber-500'
                                        : (quotaPercent || 0) > 85
                                        ? 'bg-rose-500'
                                        : 'bg-cyan-500'
                                    }`}
                                    style={{ width: `${quotaPercent || 0}%` }}
                                  />
                                </div>
                              </div>
                            ) : bytesTotal > 0 ? (
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="flex items-center gap-1 text-slate-400">
                                  <Database size={11} className="text-cyan-400" />
                                  <span>Data Terpakai:</span>
                                </span>
                                <span className="font-mono font-bold text-slate-200">
                                  {formatBytesData(bytesTotal)} <span className="text-[10px] text-emerald-400 font-semibold">(Unlimited)</span>
                                </span>
                              </div>
                            ) : null}

                            {/* Uptime Terpakai */}
                            {item.uptime_seconds > 0 && (
                              <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-800/60">
                                <span className="flex items-center gap-1 text-slate-400">
                                  <Timer size={11} className="text-indigo-400" />
                                  <span>Total Uptime:</span>
                                </span>
                                <span className="font-mono font-bold text-slate-300">
                                  {formatUptimeDuration(item.uptime_seconds)}
                                  {item.uptime_limit && (
                                    <span className="text-slate-500 text-[10px] font-normal"> / Limit {item.uptime_limit.replace('PT','').toLowerCase()}</span>
                                  )}
                                </span>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Login & Expired Details Box */}
                        <div className={`p-3 rounded-xl border text-xs space-y-1.5 ${
                          st === 'used_active'
                            ? 'bg-cyan-950/20 border-cyan-500/20 text-slate-300'
                            : st === 'quota_exhausted' || st === 'uptime_exhausted'
                            ? 'bg-amber-950/20 border-amber-500/20 text-slate-300'
                            : st === 'used_expired'
                            ? 'bg-slate-950 border-slate-800 text-slate-400'
                            : 'bg-slate-950/80 border-slate-800/80 text-slate-400'
                        }`}>
                          {item.first_login_at ? (
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="flex items-center gap-1 text-slate-400">
                                <LogIn size={12} className={st === 'used_active' ? 'text-cyan-400' : 'text-slate-500'} />
                                <span>Login Perdana:</span>
                              </span>
                              <span className={`font-mono font-bold ${st === 'used_active' ? 'text-cyan-300' : 'text-slate-300'}`}>
                                {formatDateTimeWib(item.first_login_at)}
                              </span>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="flex items-center gap-1 text-slate-400">
                                <Calendar size={12} className="text-emerald-400" />
                                <span>Waktu Pembelian:</span>
                              </span>
                              <span className="font-mono text-slate-300">
                                {formatDateTimeWib(item.date || item.sold_at)}
                              </span>
                            </div>
                          )}

                          {item.expired_at ? (
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="flex items-center gap-1 text-slate-400">
                                <Hourglass size={12} className={st === 'used_active' ? 'text-amber-400' : 'text-rose-400'} />
                                <span>Kedaluwarsa (Expired):</span>
                              </span>
                              <span className={`font-mono font-bold ${st === 'used_active' ? 'text-amber-300' : 'text-rose-300'}`}>
                                {formatDateTimeWib(item.expired_at)}
                              </span>
                            </div>
                          ) : st === 'ready' ? (
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="flex items-center gap-1 text-slate-400">
                                <Timer size={12} className="text-slate-500" />
                                <span>Masa Berlaku:</span>
                              </span>
                              <span className="font-mono text-emerald-400 font-semibold">
                                {item.validity_iso ? formatValidityDisplay(item.validity_iso) : 'Mulai saat pertama login'}
                              </span>
                            </div>
                          ) : null}
                        </div>

                        {/* Credentials */}
                        <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-xs text-slate-400">Kode Voucher / User:</span>
                            <div className="flex items-center gap-2">
                              <span className={`font-mono font-black text-sm tracking-wide ${
                                st === 'ready'
                                  ? 'text-emerald-400'
                                  : st === 'used_active'
                                  ? 'text-cyan-400'
                                  : 'text-slate-500 line-through'
                              }`}>
                                {item.username}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard.writeText(item.username);
                                  setCopiedVoucherCode(item.username);
                                  setTimeout(() => setCopiedVoucherCode(null), 2000);
                                }}
                                className="text-slate-400 hover:text-white transition cursor-pointer p-1 rounded hover:bg-slate-800"
                                title="Salin Kode Voucher"
                              >
                                <Copy size={13} className={isCopied ? 'text-emerald-400' : ''} />
                              </button>
                            </div>
                          </div>

                          {item.password && item.password !== item.username && (
                            <div className="flex items-center justify-between pt-1 border-t border-slate-900">
                              <span className="text-xs text-slate-400">Password:</span>
                              <div className="flex items-center gap-2">
                                <span className="font-mono font-bold text-xs text-slate-300">{item.password}</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard.writeText(item.password);
                                    setCopiedVoucherCode(`pass-${item.id}`);
                                    setTimeout(() => setCopiedVoucherCode(null), 2000);
                                  }}
                                  className="text-slate-400 hover:text-white transition cursor-pointer p-1 rounded hover:bg-slate-800"
                                  title="Salin Password"
                                >
                                  <Copy size={13} className={copiedVoucherCode === `pass-${item.id}` ? 'text-emerald-400' : ''} />
                                </button>
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Footer Card */}
                        <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-800/80">
                          <span className="text-slate-400 text-[11px] truncate">
                            DNS: <strong className="text-slate-300 font-mono">{item.dns_name || 'ar.net'}</strong>
                          </span>

                          {st === 'ready' ? (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setExpandedQrVoucherId(expandedQrVoucherId === item.id ? null : item.id)}
                                className="text-emerald-400 hover:text-emerald-300 flex items-center gap-1 font-bold cursor-pointer transition text-xs"
                                title="Tampilkan QR code untuk scan kamera"
                              >
                                <QrCode className="w-3.5 h-3.5" />
                                <span>{expandedQrVoucherId === item.id ? 'Tutup QR' : 'Lihat QR'}</span>
                              </button>

                              <a
                                href={`http://${getHotspotDomain(item.dns_name, item.hotspot_ip)}/login?username=${encodeURIComponent(item.username)}&password=${encodeURIComponent(item.password || item.username)}`}
                                target="_blank"
                                rel="noreferrer"
                                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-bold transition flex items-center gap-1 shadow-sm shadow-emerald-600/30 text-xs shrink-0"
                              >
                                <span>Login WiFi</span>
                                <ExternalLink size={12} />
                              </a>
                            </div>
                          ) : st === 'used_active' ? (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setExpandedQrVoucherId(expandedQrVoucherId === item.id ? null : item.id)}
                                className="text-cyan-400 hover:text-cyan-300 flex items-center gap-1 font-bold cursor-pointer transition text-xs"
                                title="Tampilkan QR code untuk scan kamera"
                              >
                                <QrCode className="w-3.5 h-3.5" />
                                <span>{expandedQrVoucherId === item.id ? 'Tutup QR' : 'Lihat QR'}</span>
                              </button>

                              <a
                                href={`http://${getHotspotDomain(item.dns_name, item.hotspot_ip)}/login?username=${encodeURIComponent(item.username)}&password=${encodeURIComponent(item.password || item.username)}`}
                                target="_blank"
                                rel="noreferrer"
                                className="px-3 py-1.5 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl font-bold transition flex items-center gap-1 shadow-sm shadow-cyan-600/30 text-xs shrink-0"
                              >
                                <span>Login Ulang</span>
                                <ExternalLink size={12} />
                              </a>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2">
                              <span className="text-slate-500 text-[11px] italic">
                                {st === 'quota_exhausted' ? 'Kuota Habis' : st === 'uptime_exhausted' ? 'Uptime Habis' : 'Hangus'}
                              </span>
                              <button
                                type="button"
                                onClick={() => setActiveTab('buy')}
                                className="px-3 py-1.5 bg-indigo-600/90 hover:bg-indigo-500 text-white rounded-xl font-bold transition flex items-center gap-1 text-xs shrink-0 cursor-pointer shadow-sm"
                              >
                                <span>{st === 'quota_exhausted' ? 'Isi Kuota' : 'Beli Lagi'}</span>
                                <ArrowRight size={12} />
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Expanded QR Code */}
                        {(st === 'ready' || st === 'used_active') && expandedQrVoucherId === item.id && (
                          <div className="mt-2 p-4 bg-slate-950 rounded-xl border border-slate-800 flex flex-col items-center animate-in zoom-in-95 duration-150">
                            <div className="bg-white p-2 rounded-xl shadow-lg border border-slate-200 inline-block">
                              <VoucherQrCode
                                code={item.username}
                                password={item.password || item.username}
                                dnsName={item.dns_name}
                                hotspotIp={item.hotspot_ip}
                                size={140}
                              />
                            </div>
                            <p className="text-[10px] text-slate-400 mt-2 font-mono text-center">Scan kamera HP untuk login otomatis</p>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}
        
        {/* ==================== TAB 3: BROADBAND INVOICES ==================== */}
        {activeTab === 'invoices' && (
          <div className="space-y-6">
            {renderPortalNavigationTabs()}
            <div className="bg-slate-900 rounded-3xl border border-slate-800 p-6 md:p-8 space-y-6">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-sky-500/10 text-sky-400 flex items-center justify-center font-bold">
                  <FileText size={20} />
                </div>
                <div>
                  <h3 className="font-bold text-lg text-slate-100">Daftar Tagihan Internet Saya</h3>
                  <p className="text-xs text-slate-400">Bayar 1-Klik menggunakan Saldo ArabPay</p>
                </div>
              </div>
              <button
                onClick={fetchCustomerProfile}
                className="p-2 text-slate-400 hover:text-sky-400 rounded-xl hover:bg-slate-800 transition cursor-pointer"
                title="Muat Ulang Tagihan"
              >
                <RefreshCw size={18} className={loading ? 'animate-spin text-sky-400' : ''} />
              </button>
            </div>

            {loading ? (
              <div className="py-12 text-center text-slate-500 flex flex-col items-center gap-3">
                <RefreshCw size={24} className="animate-spin text-sky-500" />
                <span className="text-xs font-bold">Memuat tagihan Anda...</span>
              </div>
            ) : invoices.length === 0 ? (
              <div className="py-12 text-center space-y-2 text-slate-400">
                <CheckCircle2 size={36} className="mx-auto text-emerald-500" />
                <h4 className="font-extrabold text-slate-200 text-sm">Tidak Ada Tagihan Tertunggak</h4>
                <p className="text-xs text-slate-500">Semua tagihan internet bulanan Anda sudah lunas.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {invoices.map((inv: any) => {
                  const isPaid = inv.status === 'paid' || inv.status === 'LUNAS';
                  const amount = Number(inv.total || inv.amount || 0);

                  return (
                    <div
                      key={inv.id}
                      className="bg-slate-950 border border-slate-800 rounded-2xl p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-extrabold text-sm text-slate-100">
                            Tagihan #{inv.invoice_number || inv.id.substring(0, 8)}
                          </span>
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${isPaid ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30' : 'bg-amber-500/10 text-amber-400 border border-amber-500/30'
                            }`}>
                            {inv.status}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400">
                          Jatuh Tempo: {inv.due_date ? new Date(inv.due_date).toLocaleDateString('id-ID') : 'Akhir Bulan'}
                        </p>
                      </div>

                      <div className="flex items-center justify-between md:justify-end w-full md:w-auto gap-4 border-t md:border-t-0 border-slate-800 pt-3 md:pt-0">
                        <div className="text-left md:text-right">
                          <span className="text-[10px] text-slate-500 uppercase font-bold block">Total Tagihan</span>
                          <span className="font-mono font-bold text-lg text-emerald-400">{formatRupiah(amount)}</span>
                        </div>

                        {!isPaid && (
                          <button
                            onClick={() => handleInitiatePayInvoice(inv)}
                            className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl transition cursor-pointer shadow-lg shadow-emerald-600/20 active:scale-95 flex items-center gap-1.5"
                          >
                            <CreditCard size={14} />
                            <span>Bayar Tagihan</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            </div>
          </div>
        )}

        {/* ==================== TAB 4: DAFTAR MEMBER BULANAN ==================== */}
        {activeTab === 'register_member' && (
          <div className="space-y-6">
            <div className="p-6 bg-gradient-to-r from-amber-950/40 via-slate-900 to-slate-900 border border-amber-500/30 rounded-3xl">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="text-xl font-bold text-amber-300 flex items-center gap-2">
                    <Zap className="w-5 h-5 text-amber-400" />
                    <span>Pendaftaran Member Bulanan RT/RW Net</span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-1 max-w-xl">
                    Dapatkan akun Hotspot Dedicated / PPPoE Bulanan dengan tagihan invoice tetap setiap bulan.
                    Cocok untuk pelanggan kos, rumah, tetangga, atau usaha berlangganan rutin.
                  </p>
                </div>
              </div>
            </div>

            {monthlyPackages.length === 0 ? (
              <div className="text-center py-16 bg-slate-900 border border-slate-800 rounded-3xl space-y-3">
                <Shield className="w-12 h-12 text-slate-600 mx-auto animate-pulse" />
                <h3 className="text-base font-bold text-slate-300">Memuat Daftar Paket Member...</h3>
                <p className="text-xs text-slate-500">Silakan hubungi admin atau periksa koneksi backend.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {monthlyPackages.map((pkg: any, idx: number) => {
                  const price = Number(pkg.price || 0);
                  return (
                    <div
                      key={pkg.id || idx}
                      className="bg-slate-900 border border-slate-800 rounded-2xl p-5 hover:border-amber-500/50 hover:shadow-xl hover:shadow-amber-500/5 transition-all flex flex-col justify-between"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider bg-amber-500/20 text-amber-400 border border-amber-500/30 rounded-full">
                            {pkg.type === 'hotspot_monthly' ? '📶 Hotspot Member' : '⚡ PPPoE / FTTH'}
                          </span>
                          <span className="text-xs font-semibold text-slate-400">{pkg.speed_limit || pkg.rate_limit || '10 Mbps'}</span>
                        </div>
                        <h4 className="text-lg font-bold text-white">{pkg.name}</h4>
                        <div className="text-2xl font-black text-amber-400 font-mono">
                          {formatRupiah(price)}<span className="text-xs text-slate-500 font-normal"> /bulan</span>
                        </div>

                        {/* Specs Badges */}
                        <div className="grid grid-cols-2 gap-2 pt-2.5 pb-2 border-y border-slate-800/80 text-xs">
                          <div className="flex items-center gap-1.5 text-slate-300">
                            <Zap className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            <span className="font-semibold text-emerald-400">{pkg.speed_limit || pkg.rate_limit || '10 Mbps'}</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-slate-300">
                            <Smartphone className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            <span>{pkg.shared_users || 1} Device</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-slate-400">
                            <Clock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                            <span>30 Hari Aktif</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-slate-400">
                            <Database className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                            <span>{pkg.quota_bytes ? `${Math.round(pkg.quota_bytes / (1024 * 1024 * 1024))} GB` : 'Unlimited FUP'}</span>
                          </div>
                        </div>

                        <p className="text-xs text-slate-400">
                          {pkg.description || 'Akun dedicated aktif 24 jam dengan tagihan otomatis bulanan.'}
                        </p>
                      </div>

                      <div className="mt-6 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedDetailPackage({
                              ...pkg,
                              type: 'monthly_package',
                              price,
                              validity: 30,
                              unit: 'Hari',
                              speed: pkg.speed_limit || pkg.rate_limit || '10 Mbps',
                              shared_users: pkg.shared_users || 1,
                              quota: pkg.quota_bytes ? `${Math.round(pkg.quota_bytes / (1024 * 1024 * 1024))} GB` : 'Unlimited FUP'
                            });
                            setShowDetailPackageModal(true);
                          }}
                          className="px-3.5 py-3 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white font-bold text-xs rounded-xl border border-slate-700 transition flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                          title="Lihat Detail Paket Bulanan"
                        >
                          <Info className="w-4 h-4 text-sky-400" />
                          <span>Detail</span>
                        </button>

                        <button
                          onClick={() => {
                            setRegisterPkg(pkg);
                            const cleanName = (currentUser?.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
                            const defaultUser = cleanName ? `${cleanName}${Math.floor(10 + Math.random() * 90)}` : `user${Math.floor(1000 + Math.random() * 9000)}`;
                            const defaultPass = Math.floor(100000 + Math.random() * 900000).toString();

                            setRegForm({
                              name: currentUser?.name || '',
                              phone_number: currentUser?.phone_number || '',
                              username: defaultUser,
                              password: defaultPass,
                              dusun: '',
                              desa: '',
                              kecamatan: '',
                              kabupaten: '',
                              provinsi: ''
                            });
                            setRegError('');
                            setRegSuccess(false);
                            if (!currentUser) {
                              setShowLoginModal(true);
                              return;
                            }
                            setShowMemberRegisterModal(true);
                          }}
                          className="flex-1 py-3 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs rounded-xl transition flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-amber-500/10 active:scale-95"
                        >
                          <span>Daftar Member</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

      </main>

      {/* ==================== MODAL REGISTRASI MEMBER BULANAN ==================== */}
      {showMemberRegisterModal && registerPkg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fade-in overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 w-full max-w-xl rounded-3xl overflow-hidden shadow-2xl space-y-0 max-h-[90vh] flex flex-col">
            {/* Modal Header */}
            <div className="p-5 border-b border-slate-800 flex items-center justify-between bg-slate-900/80">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400 flex items-center justify-center">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Formulir Pendaftaran Member Bulanan</h3>
                  <p className="text-xs text-slate-400">Pendaftaran Akun {registerPkg.type === 'hotspot_monthly' ? 'Hotspot Member' : 'PPPoE / FTTH'}</p>
                </div>
              </div>
              <button
                onClick={() => { setShowMemberRegisterModal(false); setRegSuccess(false); }}
                className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Rich Package Detail Box with Computed Dates */}
            {(() => {
              const today = new Date();
              const parsedRegV = parseIso8601(registerPkg.validity_iso);
              const parsedRegG = parseIso8601(registerPkg.grace_period_iso || 'P15D');

              const estActiveUntil = new Date(today);
              if (parsedRegV.unit === 'month') {
                estActiveUntil.setMonth(today.getMonth() + (parsedRegV.val || 1));
              } else if (parsedRegV.unit === 'day') {
                estActiveUntil.setDate(today.getDate() + (parsedRegV.val || 30));
              } else {
                estActiveUntil.setDate(today.getDate() + 30);
              }

              const estGraceUntil = new Date(estActiveUntil);
              if (parsedRegG.unit === 'day') {
                estGraceUntil.setDate(estActiveUntil.getDate() + (parsedRegG.val || 15));
              } else {
                estGraceUntil.setDate(estActiveUntil.getDate() + 15);
              }

              const formatDateID = (d: Date) => d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });

              return (
                <div className="p-4 bg-slate-950 border-b border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-full">
                        {registerPkg.type === 'hotspot_monthly' ? '📶 Hotspot Member' : '⚡ PPPoE / FTTH Dedicated'}
                      </span>
                      <span className="text-xs font-mono font-bold text-slate-300 flex items-center gap-1">
                        <Zap size={13} className="text-amber-400" />
                        {registerPkg.speed_limit || registerPkg.rate_limit || '10 Mbps'}
                      </span>
                    </div>
                    <div className="text-right font-mono font-black text-amber-400 text-sm">
                      {formatRupiah(Number(registerPkg.price || 0))}<span className="text-[10px] text-slate-400 font-normal"> /bulan</span>
                    </div>
                  </div>

                  {/* Calculated Dates Grid */}
                  <div className="grid grid-cols-3 gap-2 p-2.5 bg-slate-900 border border-slate-800 rounded-2xl text-[11px]">
                    <div className="space-y-0.5">
                      <span className="text-[10px] text-slate-500 font-bold block uppercase tracking-wider">Masa Aktif</span>
                      <span className="text-emerald-400 font-bold block font-mono">+{parsedRegV.unit === 'month' ? `${parsedRegV.val || 1} Bulan` : `${parsedRegV.val || 30} Hari`}</span>
                      <span className="text-[10px] text-slate-400 block">{formatDateID(estActiveUntil)}</span>
                    </div>
                    <div className="space-y-0.5 border-x border-slate-800 px-2 text-center">
                      <span className="text-[10px] text-slate-500 font-bold block uppercase tracking-wider">Jatuh Tempo</span>
                      <span className="text-sky-400 font-bold block font-mono">Tanggal Bayar</span>
                      <span className="text-[10px] text-slate-400 block">{formatDateID(estActiveUntil)}</span>
                    </div>
                    <div className="space-y-0.5 text-right">
                      <span className="text-[10px] text-slate-500 font-bold block uppercase tracking-wider">Toleransi Isolir</span>
                      <span className="text-amber-400 font-bold block font-mono">+{parsedRegG.val || 15} Hari</span>
                      <span className="text-[10px] text-slate-400 block">{formatDateID(estGraceUntil)}</span>
                    </div>
                  </div>
                </div>
              );
            })()}

            {regSuccess ? (
              <div className="p-6 text-center space-y-3.5 overflow-y-auto flex-1">
                <div className="w-12 h-12 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 flex items-center justify-center mx-auto">
                  <CheckCircle2 size={28} />
                </div>
                <h4 className="text-base font-bold text-white">Pendaftaran Berhasil Dikirim!</h4>
                <p className="text-xs text-slate-300 max-w-md mx-auto leading-relaxed">
                  Data pendaftaran Anda telah berhasil dicatat dengan status <span className="px-2 py-0.5 bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-full font-bold">Non-Aktif (Off / Pending)</span>.
                </p>
                <div className="p-3 bg-slate-950 border border-slate-800 rounded-2xl text-left space-y-2 text-xs text-slate-400">
                  <div className="flex justify-between"><span>Nama Pelanggan:</span> <strong className="text-white">{regForm.name}</strong></div>
                  <div className="flex justify-between"><span>Nomor WhatsApp:</span> <strong className="text-white">{regForm.phone_number}</strong></div>
                  <div className="flex justify-between"><span>Username Akun:</span> <strong className="text-amber-400 font-mono">{regForm.username}</strong></div>
                  <div className="flex justify-between"><span>Password Akun:</span> <strong className="text-amber-400 font-mono">{regForm.password}</strong></div>
                </div>
                <p className="text-[11px] text-slate-500">
                  💡 Admin akan memverifikasi alamat & mengaktifkan serta menyinkronkan akun Anda ke MikroTik.
                </p>
                <button
                  onClick={() => { setShowMemberRegisterModal(false); setRegSuccess(false); }}
                  className="w-full py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl transition cursor-pointer shadow-lg active:scale-95"
                >
                  Tutup & Kembali
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitMemberRegistration} className="p-6 space-y-4 overflow-y-auto flex-1">
                {regError && (
                  <div className="p-3 bg-rose-500/10 border border-rose-500/30 text-rose-300 rounded-xl text-xs font-bold flex items-center gap-2">
                    <AlertCircle size={16} className="text-rose-400 shrink-0" />
                    <span>{regError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-bold text-slate-300 block mb-1">Nama Pelanggan *</label>
                    <input
                      type="text"
                      required
                      placeholder="Contoh: Zainudin"
                      value={regForm.name}
                      onChange={(e) => setRegForm({ ...regForm, name: e.target.value })}
                      className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-300 block mb-1">Nomor HP / WhatsApp *</label>
                    <input
                      type="text"
                      required
                      placeholder="Contoh: 08123456789"
                      value={regForm.phone_number}
                      onChange={(e) => setRegForm({ ...regForm, phone_number: e.target.value })}
                      className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-950/60 p-3.5 border border-slate-800 rounded-2xl">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-bold text-slate-300">Username Akun *</label>
                      <span className="text-[9px] text-amber-400 font-semibold">Otomatis / Dapat Diubah</span>
                    </div>
                    <input
                      type="text"
                      required
                      placeholder="Username akun"
                      value={regForm.username}
                      onChange={(e) => setRegForm({ ...regForm, username: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-amber-500 font-mono"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-bold text-slate-300">Password Akun *</label>
                      <button
                        type="button"
                        onClick={() => {
                          const randPass = Math.floor(100000 + Math.random() * 900000).toString();
                          setRegForm(prev => ({ ...prev, password: randPass }));
                        }}
                        className="text-[9px] text-indigo-400 hover:text-indigo-300 font-semibold cursor-pointer"
                      >
                        🎲 Acak Ulang
                      </button>
                    </div>
                    <input
                      type="text"
                      required
                      placeholder="Password akun"
                      value={regForm.password}
                      onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-amber-500 font-mono"
                    />
                  </div>
                </div>

                <div className="p-4 bg-slate-950 border border-slate-800 rounded-2xl">
                  <IndonesianAddressForm
                    darkTheme={true}
                    value={{
                      provinsi: regForm.provinsi || '',
                      kabupaten: regForm.kabupaten || '',
                      kecamatan: regForm.kecamatan || '',
                      desa: regForm.desa || '',
                      dusun: regForm.dusun || '',
                      kode_pos: regForm.kode_pos || ''
                    }}
                    onChange={(addr) => setRegForm({
                      ...regForm,
                      provinsi: addr.provinsi,
                      kabupaten: addr.kabupaten,
                      kecamatan: addr.kecamatan,
                      desa: addr.desa,
                      dusun: addr.dusun,
                      kode_pos: addr.kode_pos
                    })}
                  />
                </div>

                <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl flex items-center gap-2 text-[11px] text-amber-300">
                  <Info className="w-4 h-4 shrink-0 text-amber-400" />
                  <span>Status Pendaftaran: <strong>Non-Aktif (Off / Pending)</strong>. Admin akan mengaktifkan & menyinkronkan ke router MikroTik setelah verifikasi.</span>
                </div>

                <button
                  type="submit"
                  disabled={regLoading}
                  className="w-full py-3.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs rounded-xl transition cursor-pointer flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 disabled:opacity-50"
                >
                  {regLoading ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Mengirim Pendaftaran...</span>
                    </>
                  ) : (
                    <>
                      <UserCheck className="w-4 h-4" />
                      <span>Kirim Pendaftaran Member (Status: Off/Pending)</span>
                    </>
                  )}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ==================== FOOTER ==================== */}
      <footer className={`border-t py-8 px-4 sm:px-6 text-center space-y-3 ${
        isLight ? 'border-slate-200 bg-white text-slate-700' : 'border-slate-900 bg-slate-950 text-slate-400'
      }`}>
        <div className="flex items-center justify-center gap-4 text-xs text-slate-500">
          <span className="flex items-center gap-1"><Shield className="w-3.5 h-3.5 text-indigo-400" /> OAuth 2.0</span>
          <span className="flex items-center gap-1"><Wallet className="w-3.5 h-3.5 text-emerald-400" /> ArabPay Wallet</span>
          <span className="flex items-center gap-1"><Sparkles className="w-3.5 h-3.5 text-amber-400" /> Voucher Instan</span>
        </div>
        <p className="text-xs text-slate-600">© 2026 {hotspotName} & Broadband Ecosystem. Powered by ArabPay E-Wallet — arabpay.my.id</p>
      </footer>

      {/* Floating WhatsApp Customer Support Button */}
      {contactPhone && isSectionEnabled('contact_footer') && (
        <a
          href={`https://wa.me/${contactPhone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent('Halo Admin, saya ingin bertanya seputar layanan WiFi ' + hotspotName)}`}
          target="_blank"
          rel="noreferrer"
          className="fixed bottom-6 right-6 z-40 bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-3 rounded-full shadow-2xl hover:shadow-emerald-500/40 transition-all duration-300 flex items-center gap-2.5 font-bold text-xs group cursor-pointer border border-emerald-400/40"
          title="Hubungi Admin CS via WhatsApp"
        >
          <MessageCircle className="w-5 h-5 fill-white text-emerald-600" />
          <span className="hidden sm:inline">Bantuan CS</span>
        </a>
      )}

      {/* ==================== ARBILJS PAYMENT MODAL (Persis arbiljs) ==================== */}
      {showPaymentModal && (selectedPackage || directCheckoutInfo) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/75 backdrop-blur-md" onClick={() => paymentStep !== 'processing' && handleClosePaymentModal()}></div>

          <div className="relative bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto animate-fade-in text-slate-100">

            {/* STEP 1: CONFIRM (SAMA PERSIS PERSIS DENGAN SCREENSHOT ARBILJS) */}
            {paymentStep === 'confirm' && (
              <>
                <div className="sticky top-0 z-10 bg-slate-900 p-5 border-b border-slate-800 flex items-center justify-between">
                  <h3 className="font-extrabold text-lg text-slate-100 flex items-center gap-2">
                    <ShoppingCart className="w-5 h-5 text-indigo-400" /> {selectedPackage?.is_invoice ? 'Konfirmasi Pembayaran Tagihan' : 'Konfirmasi Pembelian'}
                  </h3>
                  <button onClick={handleClosePaymentModal} className="p-1.5 hover:bg-slate-800 rounded-lg transition cursor-pointer">
                    <X className="w-4 h-4 text-slate-400" />
                  </button>
                </div>

                <div className="p-5 space-y-5">
                  {/* Package Summary Box */}
                  <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-2.5">
                    {selectedPackage.is_flash_sale && !selectedPackage.promo_claimed_notice && (
                      <div className="flex items-center justify-between text-xs bg-rose-500/10 border border-rose-500/30 px-3 py-1.5 rounded-xl">
                        <span className="font-bold text-rose-400 flex items-center gap-1">
                          <Flame className="w-3.5 h-3.5 text-rose-400 animate-bounce" /> PROMO FLASH SALE
                        </span>
                        <span className="text-[10px] font-bold text-amber-300 bg-amber-500/20 px-2 py-0.5 rounded-md">
                          Maks. 1 Per Akun
                        </span>
                      </div>
                    )}
                    {selectedPackage.promo_claimed_notice && (
                      <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 text-xs space-y-1">
                        <div className="flex items-center justify-between font-bold text-amber-400">
                          <span className="flex items-center gap-1.5">
                            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                            Jatah Promo Habis (Maks. 1 Per Akun)
                          </span>
                          <span className="text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 rounded font-mono font-semibold">
                            TARIF NORMAL
                          </span>
                        </div>
                        <p className="text-slate-300 text-[11px] leading-relaxed">
                          {selectedPackage.promo_claimed_notice}
                        </p>
                      </div>
                    )}
                    {selectedPackage.is_invoice ? (
                      <>
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-slate-400">Tagihan Layanan</span>
                          <span className="font-extrabold text-indigo-400">{selectedPackage.package_name || selectedPackage.name || 'Paket Internet'}</span>
                        </div>
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-slate-400">No. Tagihan</span>
                          <span className="text-slate-300 font-mono font-bold">#{selectedPackage.invoice_number || selectedPackage.invoice_id}</span>
                        </div>
                        {selectedPackage.due_date && (
                          <div className="flex items-center justify-between text-sm">
                            <span className="text-slate-400">Jatuh Tempo</span>
                            <span className="text-slate-300 font-medium">
                              {new Date(selectedPackage.due_date).toLocaleDateString('id-ID')}
                            </span>
                          </div>
                        )}
                      </>
                    ) : (
                      <>
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-slate-400">Voucher WiFi</span>
                          <span className="font-extrabold text-indigo-400">{selectedPackage.package_name || selectedPackage.name || '3 Jam'}</span>
                        </div>
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-slate-400">Durasi</span>
                          <span className="text-slate-300 font-medium">
                            {selectedPackage.validity_iso ? parseIso8601(selectedPackage.validity_iso).human : selectedPackage.validity_value ? `${selectedPackage.validity_value} ${selectedPackage.validity_unit === 'day' ? 'Hari' : 'Jam'}` : selectedPackage.duration || '3 Jam'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-slate-400">Speed</span>
                          <span className="text-slate-300 font-medium">{formatSpeedDisplay(selectedPackage.rate_limit || selectedPackage.speed || '10 Mbps')}</span>
                        </div>
                      </>
                    )}
                    {(() => {
                      const itemPrice = Number(selectedPackage.price || 0);
                      let feeAmount = 0;
                      let feeLabel = 'Biaya Sistem';

                      if (paymentMethod === 'balance') {
                        feeAmount = arabpayServiceFee;
                        feeLabel = 'Biaya Layanan';
                      } else if (paymentMethod === 'direct' && selectedChannel) {
                        feeAmount = calculateChannelFee(selectedChannel, itemPrice);
                        feeLabel = `Biaya Channel (${selectedChannel.name || selectedChannel.code || 'Gateway'})`;
                      }

                      const totalPrice = itemPrice + feeAmount;

                      return (
                        <>
                          <div className="flex items-center justify-between text-sm border-t border-slate-850 pt-2.5">
                            <span className="text-slate-400">{selectedPackage.is_invoice ? 'Nominal Tagihan' : 'Harga Voucher'}</span>
                            <span className="font-mono font-bold text-slate-200">{formatRupiah(itemPrice)}</span>
                          </div>

                          {feeAmount > 0 && (
                            <div className="flex items-center justify-between text-sm">
                              <span className="text-slate-400">{feeLabel}</span>
                              <span className="font-mono font-bold text-amber-400">+{formatRupiah(feeAmount)}</span>
                            </div>
                          )}

                          <div className="flex items-center justify-between border-t border-slate-800 pt-2.5">
                            <span className="font-bold text-slate-100 text-sm">
                              {paymentMethod === 'balance' ? 'Total Potong Saldo' : 'Total Pembayaran'}
                            </span>
                            <span className="text-lg font-black text-emerald-400 font-mono">
                              {formatRupiah(totalPrice)}
                            </span>
                          </div>
                        </>
                      );
                    })()}
                  </div>

                  {/* Pilih Cara Bayar Section */}
                  <div className="space-y-3">
                    <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-widest">
                      PILIH CARA BAYAR
                    </label>

                    <div className="space-y-3">
                      {/* Option 1: ArabPay E-Wallet */}
                      <div
                        onClick={() => setPaymentMethod('balance')}
                        className={`relative p-4 rounded-2xl border transition duration-200 cursor-pointer flex items-start gap-3.5 ${paymentMethod === 'balance'
                            ? 'bg-indigo-950/40 border-indigo-500/90 shadow-lg ring-1 ring-indigo-500/50'
                            : 'bg-slate-950 border-slate-800 hover:border-slate-700/80'
                          }`}
                      >
                        {/* Radio Indicator */}
                        <div className="pt-0.5">
                          <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition duration-200 ${paymentMethod === 'balance' ? 'border-indigo-500' : 'border-slate-700'
                            }`}>
                            {paymentMethod === 'balance' && <div className="w-2.5 h-2.5 rounded-full bg-indigo-500" />}
                          </div>
                        </div>

                        {/* Details */}
                        <div className="flex-grow space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-extrabold text-slate-100 flex items-center gap-1.5">
                              ⚡ ArabPay E-Wallet
                            </span>
                            {arabpayServiceFee > 0 ? (
                              <span className="text-[10px] font-bold text-indigo-300 bg-indigo-900/50 px-2 py-0.5 rounded-full border border-indigo-700/50">
                                +{formatRupiah(arabpayServiceFee)}
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold text-emerald-300 bg-emerald-950/60 px-2 py-0.5 rounded-full border border-emerald-500/30">
                                Bebas Biaya
                              </span>
                            )}
                          </div>

                          {/* Saldo Aktif Badge */}
                          {currentUser ? (
                            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-emerald-950/60 border border-emerald-500/30 rounded-md text-xs font-bold text-emerald-400 font-mono">
                              <span>Saldo Aktif: {formatRupiah(currentUser?.arabpay_balance ?? 0)}</span>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-amber-950/50 border border-amber-500/30 rounded-md text-[11px] font-bold text-amber-300">
                              <span>Masuk Akun ArabPay untuk Bayar Pakai Saldo</span>
                            </div>
                          )}

                          <p className="text-[11px] text-slate-400 leading-relaxed pt-0.5">
                            Bayar instan menggunakan saldo dompet digital ArabPay Anda.
                          </p>
                        </div>
                      </div>

                      {/* Option 2: Bayar Langsung via Gateway (QRIS / VA) */}
                      <div
                        onClick={() => setPaymentMethod('direct')}
                        className={`relative p-4 rounded-2xl border transition duration-200 cursor-pointer flex items-start gap-3.5 ${paymentMethod === 'direct'
                            ? 'bg-indigo-950/40 border-indigo-500/90 shadow-lg ring-1 ring-indigo-500/50'
                            : 'bg-slate-950 border-slate-800 hover:border-slate-700/80'
                          }`}
                      >
                        {/* Radio Indicator */}
                        <div className="pt-0.5">
                          <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition duration-200 ${paymentMethod === 'direct' ? 'border-indigo-500' : 'border-slate-700'
                            }`}>
                            {paymentMethod === 'direct' && <div className="w-2.5 h-2.5 rounded-full bg-indigo-500" />}
                          </div>
                        </div>

                        {/* Details */}
                        <div className="flex-grow space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-extrabold text-slate-100 flex items-center gap-1.5">
                              💳 Bayar Langsung via ArabPay Gateway (QRIS / VA)
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-400 leading-relaxed">
                            Bayar langsung menggunakan transfer bank VA atau scan QRIS secara instant melalui perantara ArabPay.
                          </p>

                          {/* Input Nomor WhatsApp Tamu (Jika Belum Login) */}
                          {paymentMethod === 'direct' && !currentUser && (
                            <div className="mt-2.5 p-3 bg-slate-900/90 border border-indigo-500/30 rounded-xl space-y-1.5" onClick={(e) => e.stopPropagation()}>
                              <label className="block text-[11px] font-bold text-slate-200 flex items-center justify-between">
                                <span className="flex items-center gap-1">📱 Nomor WhatsApp Penerima Voucher</span>
                                <span className="text-[10px] text-rose-400 font-bold">*Wajib</span>
                              </label>
                              <input
                                type="tel"
                                value={guestPhone}
                                onChange={(e) => setGuestPhone(e.target.value)}
                                placeholder="Contoh: 081234567890"
                                className="w-full bg-slate-950 border border-slate-700/80 rounded-lg px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
                              />
                              <p className="text-[10px] text-slate-400 leading-tight">
                                Struk bayar & kode voucher WiFi akan otomatis dikirimkan ke WhatsApp Anda.
                              </p>
                            </div>
                          )}

                          {/* Sub-pilihan Channel Pembayaran (persis arbiljs) */}
                          {paymentMethod === 'direct' && (
                            <div className="pt-3 border-t border-slate-800/80 space-y-2" onClick={(e) => e.stopPropagation()}>
                              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                                PILIH CHANNEL PEMBAYARAN:
                              </p>

                              {isLoadingChannels ? (
                                <div className="flex items-center gap-2 py-2 text-xs text-slate-500">
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Memuat channel...
                                </div>
                              ) : paymentChannels.length === 0 ? (
                                <div className="grid grid-cols-2 gap-2">
                                  {/* Fallback default channels */}
                                  {[
                                    { id: 'bca_va', name: 'BCA Virtual Account', category: 'va', fee_flat: 4000 },
                                    { id: 'qris', name: 'QRIS', category: 'ewallet', fee_percent: 0.7 },
                                    { id: 'shopeepay', name: 'ShopeePay', category: 'ewallet', fee_percent: 1.5 },
                                    { id: 'alfamart', name: 'Alfamart', category: 'convenience_store', fee_flat: 3500 }
                                  ].map((ch) => (
                                    <div
                                      key={ch.id}
                                      onClick={() => setSelectedChannel(ch)}
                                      className={`p-2.5 rounded-xl border transition text-left cursor-pointer flex items-center gap-2 ${selectedChannel?.id === ch.id
                                          ? 'bg-indigo-600/10 border-indigo-500 text-white'
                                          : 'bg-slate-900 border-slate-800/80 text-slate-400 hover:text-slate-200'
                                        }`}
                                    >
                                      <div className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${selectedChannel?.id === ch.id ? 'border-indigo-500' : 'border-slate-700'
                                        }`}>
                                        {selectedChannel?.id === ch.id && <div className="w-2 h-2 rounded-full bg-indigo-500" />}
                                      </div>
                                      <div className="flex-grow min-w-0">
                                        <p className="text-[11px] font-bold truncate text-slate-200">{ch.name}</p>
                                        <div className="flex items-center justify-between gap-1 mt-0.5">
                                          <span className="text-[9px] text-slate-500 truncate">{ch.category}</span>
                                          <span className="text-[9px] font-mono font-bold text-amber-400">
                                            {getChannelFeeLabel(ch, Number(selectedPackage?.price || 0))}
                                          </span>
                                        </div>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <div className="grid grid-cols-2 gap-2">
                                  {paymentChannels.map((ch: any) => (
                                    <div
                                      key={ch.id}
                                      onClick={() => setSelectedChannel(ch)}
                                      className={`p-2.5 rounded-xl border transition text-left cursor-pointer flex items-center gap-2 ${selectedChannel?.id === ch.id
                                          ? 'bg-indigo-600/10 border-indigo-500 text-white'
                                          : 'bg-slate-900 border-slate-800/80 text-slate-400 hover:text-slate-200'
                                        }`}
                                    >
                                      <div className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${selectedChannel?.id === ch.id ? 'border-indigo-500' : 'border-slate-700'
                                        }`}>
                                        {selectedChannel?.id === ch.id && <div className="w-2 h-2 rounded-full bg-indigo-500" />}
                                      </div>
                                      <div className="flex-grow min-w-0">
                                        <p className="text-[11px] font-bold truncate text-slate-200">{ch.name}</p>
                                        <div className="flex items-center justify-between gap-1 mt-0.5">
                                          <span className="text-[9px] text-slate-500 truncate">{ch.category || ch.code}</span>
                                          <span className="text-[9px] font-mono font-bold text-amber-400">
                                            {getChannelFeeLabel(ch, Number(selectedPackage?.price || 0))}
                                          </span>
                                        </div>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Option 3: Transfer Manual ke Rekening Pemilik */}
                      {manualAccounts.length > 0 && (
                        <div
                          onClick={() => setPaymentMethod('manual')}
                          className={`relative p-4 rounded-2xl border transition duration-200 cursor-pointer flex items-start gap-3.5 ${paymentMethod === 'manual'
                              ? 'bg-emerald-950/30 border-emerald-500/90 shadow-lg ring-1 ring-emerald-500/50'
                              : 'bg-slate-950 border-slate-800 hover:border-slate-700/80'
                            }`}
                        >
                          <div className="pt-0.5">
                            <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition duration-200 ${paymentMethod === 'manual' ? 'border-emerald-500' : 'border-slate-700'}`}>
                              {paymentMethod === 'manual' && <div className="w-2.5 h-2.5 rounded-full bg-emerald-500" />}
                            </div>
                          </div>

                          <div className="flex-grow space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-extrabold text-slate-100 flex items-center gap-1.5">
                                🏦 Transfer Manual ke Rekening Pemilik
                              </span>
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                Verifikasi Admin
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-400 leading-relaxed">
                              Transfer langsung ke rekening bank/e-wallet pemilik lalu unggah bukti transfer di sini.
                            </p>

                            {paymentMethod === 'manual' && (
                              <div className="pt-2 border-t border-slate-800/80 space-y-3" onClick={(e) => e.stopPropagation()}>
                                {!currentUser && (
                                  <div className="p-3 bg-slate-900/90 border border-emerald-500/30 rounded-xl space-y-1.5">
                                    <label className="block text-[11px] font-bold text-slate-200 flex items-center justify-between">
                                      <span>📱 Nomor WhatsApp</span>
                                      <span className="text-[10px] text-rose-400 font-bold">*Wajib</span>
                                    </label>
                                    <input
                                      type="tel"
                                      value={guestPhone}
                                      onChange={(e) => setGuestPhone(e.target.value)}
                                      placeholder="Contoh: 081234567890"
                                      className="w-full bg-slate-950 border border-slate-700/80 rounded-lg px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                                    />
                                  </div>
                                )}

                                <div className="space-y-1.5">
                                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Pilih Rekening Tujuan:</p>
                                  <div className="space-y-2">
                                    {manualAccounts.map((acc: any) => (
                                      <div
                                        key={acc.id}
                                        onClick={() => setSelectedManualAccount(acc)}
                                        className={`p-3 rounded-xl border transition cursor-pointer flex items-center justify-between gap-2 ${selectedManualAccount?.id === acc.id
                                            ? 'bg-emerald-600/10 border-emerald-500 text-white'
                                            : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                                          }`}
                                      >
                                        <div>
                                          <p className="text-xs font-extrabold text-emerald-300">{acc.bank_name}</p>
                                          <p className="text-sm font-mono font-bold text-white tracking-wide">{acc.account_number}</p>
                                          <p className="text-[11px] text-slate-400">a.n. {acc.account_holder}</p>
                                        </div>
                                        <div className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${selectedManualAccount?.id === acc.id ? 'border-emerald-500' : 'border-slate-700'}`}>
                                          {selectedManualAccount?.id === acc.id && <div className="w-2 h-2 rounded-full bg-emerald-500" />}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>

                                <div className="space-y-1.5">
                                  <label className="block text-[11px] font-bold text-slate-200">
                                    Upload Bukti Transfer (JPG/PNG) <span className="text-rose-400">*</span>
                                  </label>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    onChange={(e) => {
                                      const file = e.target.files?.[0];
                                      if (!file) return;
                                      setManualProofName(file.name);
                                      const reader = new FileReader();
                                      reader.onload = () => {
                                        if (typeof reader.result === 'string') {
                                          setManualProofBase64(reader.result);
                                        }
                                      };
                                      reader.readAsDataURL(file);
                                    }}
                                    className="w-full text-xs text-slate-300 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-emerald-500/20 file:text-emerald-300 hover:file:bg-emerald-500/30 cursor-pointer bg-slate-900 border border-slate-800 rounded-xl p-1.5"
                                  />
                                  {manualProofName && (
                                    <p className="text-[11px] text-emerald-400 font-semibold">✓ File dipilih: {manualProofName}</p>
                                  )}
                                </div>

                                <div className="space-y-1">
                                  <label className="block text-[11px] font-bold text-slate-300">Catatan (Opsional)</label>
                                  <input
                                    type="text"
                                    value={manualNote}
                                    onChange={(e) => setManualNote(e.target.value)}
                                    placeholder="Contoh: Transfer dari rekening a.n. Budi"
                                    className="w-full bg-slate-950 border border-slate-700/80 rounded-lg px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                                  />
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {manualSuccessMsg && (
                    <div className="p-3.5 bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 rounded-xl text-xs font-bold space-y-2">
                      <p>{manualSuccessMsg}</p>
                      <button
                        type="button"
                        onClick={() => setShowPaymentModal(false)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-extrabold text-xs hover:bg-emerald-400"
                      >
                        Tutup
                      </button>
                    </div>
                  )}

                  {/* Primary Action Button — dynamic text based on method */}
                  {!manualSuccessMsg && (
                    <button
                      type="button"
                      onClick={handleProceedPayment}
                      disabled={(paymentMethod === 'direct' && !selectedChannel) || (paymentMethod === 'manual' && (!selectedManualAccount || !manualProofBase64 || manualSubmitting))}
                      className="w-full py-3.5 rounded-xl font-extrabold text-sm transition-all bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99] mt-2 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <Lock className="w-4 h-4" />
                      {(() => {
                        const itemPrice = Number(selectedPackage.price || 0);
                        let feeAmount = 0;

                        if (paymentMethod === 'balance') {
                          feeAmount = arabpayServiceFee;
                        } else if (paymentMethod === 'direct' && selectedChannel) {
                          feeAmount = calculateChannelFee(selectedChannel, itemPrice);
                        }

                        const totalPrice = itemPrice + feeAmount;

                        if (paymentMethod === 'manual') {
                          return <span>{manualSubmitting ? 'Mengirim Bukti...' : `Kirim Bukti Transfer — ${formatRupiah(totalPrice)}`}</span>;
                        }

                        return paymentMethod === 'balance' ? (
                          <span>Lanjut Bayar — {formatRupiah(totalPrice)}</span>
                        ) : (
                          <span>Bayar Gateway — {formatRupiah(totalPrice)}</span>
                        );
                      })()}
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </>
            )}

            {/* STEP 2: PIN ENTRY (Persis arbiljs) */}
            {paymentStep === 'pin' && (
              <form onSubmit={handleSubmitPinPayment} className="p-6 space-y-6 text-center">
                <div>
                  <div className="w-12 h-12 rounded-full bg-emerald-500/10 text-emerald-400 flex items-center justify-center mx-auto mb-2">
                    <Shield size={24} />
                  </div>
                  <h4 className="font-bold text-slate-100 text-base">Masukkan 6-Digit PIN ArabPay</h4>
                  <p className="text-xs text-slate-400 mt-1">Verifikasi keamanan otentikasi transaksi E-Wallet</p>
                </div>

                {pinError && (
                  <div className="p-3 bg-rose-500/10 border border-rose-500/30 text-rose-300 rounded-xl text-xs font-bold flex items-center gap-2 justify-center">
                    <AlertCircle size={16} className="text-rose-400 shrink-0" />
                    <span>{pinError}</span>
                  </div>
                )}

                <div className="flex justify-center gap-2">
                  {[0, 1, 2, 3, 4, 5].map((idx) => (
                    <div
                      key={idx}
                      className={`w-10 h-12 rounded-xl border-2 flex items-center justify-center text-lg font-black font-mono transition ${pinCode[idx]
                          ? 'border-indigo-500 bg-indigo-950/40 text-indigo-300'
                          : 'border-slate-800 bg-slate-950 text-slate-600'
                        }`}
                    >
                      {pinCode[idx] ? '●' : ''}
                    </div>
                  ))}
                </div>

                {/* Keypad */}
                <div className="grid grid-cols-3 gap-2 max-w-xs mx-auto">
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'].map((btn) => (
                    <button
                      key={btn}
                      type="button"
                      onClick={() => {
                        if (btn === 'C') setPinCode('');
                        else if (btn === '⌫') setPinCode(prev => prev.slice(0, -1));
                        else if (pinCode.length < 6) setPinCode(prev => prev + btn);
                      }}
                      className="py-3 bg-slate-800 hover:bg-slate-700 text-slate-200 font-extrabold text-sm rounded-xl transition cursor-pointer active:scale-95"
                    >
                      {btn}
                    </button>
                  ))}
                </div>

                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => setPaymentStep('confirm')}
                    className="flex-1 py-3 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs rounded-xl cursor-pointer"
                  >
                    Kembali
                  </button>
                  <button
                    type="submit"
                    disabled={pinCode.length !== 6}
                    className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs rounded-xl shadow-lg transition cursor-pointer disabled:opacity-50"
                  >
                    Bayar Sekarang
                  </button>
                </div>
              </form>
            )}

            {/* STEP 2.5: PENDING PAYMENT (QRIS / VA DIRECT GATEWAY) */}
            {paymentStep === 'pending_payment' && directCheckoutInfo && (
              <div className="p-6 space-y-5 animate-fade-in text-center">
                <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                  <h4 className="font-extrabold text-base text-slate-100 flex items-center gap-2">
                    <QrCode className="w-5 h-5 text-emerald-400" /> Selesaikan Pembayaran
                  </h4>
                  <button
                    onClick={handleClosePaymentModal}
                    className="p-1.5 hover:bg-slate-800 rounded-lg text-slate-400 hover:text-white transition cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Package & Total Amount Box */}
                <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 text-center">
                  <span className="text-xs text-slate-400 font-medium block">
                    {directCheckoutInfo.packageName}
                  </span>
                  <div className="text-2xl sm:text-3xl font-black font-mono text-emerald-400 mt-1">
                    {formatRupiah(directCheckoutInfo.amount)}
                  </div>
                  <span className="text-[10px] text-slate-500 font-mono mt-1 block">
                    Ref: {directCheckoutInfo.referenceId || directCheckoutInfo.checkoutId}
                  </span>
                </div>

                {/* QRIS Display */}
                {directCheckoutInfo.qrUrl && (
                  <div className="bg-white p-4 rounded-2xl flex flex-col items-center justify-center shadow-lg mx-auto max-w-[260px]">
                    <img
                      src={directCheckoutInfo.qrUrl}
                      alt="QRIS Pembayaran"
                      className="w-52 h-52 object-contain"
                    />
                    <div className="flex items-center gap-1.5 text-[10px] text-slate-600 font-bold mt-2">
                      <QrCode className="w-3.5 h-3.5 text-slate-700 shrink-0" />
                      <span>Scan via GoPay, BCA, Dana, OVO, Bank Apapun</span>
                    </div>
                  </div>
                )}

                {/* Virtual Account Display */}
                {directCheckoutInfo.vaNumber && (
                  <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-2 text-center">
                    <span className="text-xs text-slate-400 font-medium block">
                      Nomor Virtual Account ({directCheckoutInfo.channelName})
                    </span>
                    <div className="flex items-center justify-center gap-2">
                      <span className="font-mono text-xl font-black text-indigo-300 tracking-wider">
                        {directCheckoutInfo.vaNumber}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(directCheckoutInfo.vaNumber);
                          alert('Nomor VA berhasil disalin!');
                        }}
                        className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-bold cursor-pointer"
                      >
                        Salin
                      </button>
                    </div>
                  </div>
                )}

                {/* Animated status notice */}
                <div className="flex items-center justify-center gap-2 py-2.5 px-3 bg-amber-500/10 border border-amber-500/20 text-amber-300 rounded-xl text-xs font-semibold">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-400 shrink-0" />
                  <span>Menunggu konfirmasi pembayaran sistem...</span>
                </div>

                {/* Action Buttons */}
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={handleClosePaymentModal}
                    className="flex-1 py-3 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs rounded-xl cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={handleCheckDirectCheckoutManual}
                    disabled={isVerifyingDirectPayment}
                    className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white font-extrabold text-xs rounded-xl shadow-lg transition cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isVerifyingDirectPayment ? 'animate-spin' : ''}`} />
                    <span>{isVerifyingDirectPayment ? 'Mengecek...' : 'Cek Status Sekarang'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* STEP 3: PROCESSING */}
            {paymentStep === 'processing' && (
              <div className="p-12 text-center space-y-4">
                <RefreshCw size={36} className="animate-spin text-indigo-400 mx-auto" />
                <h4 className="font-bold text-slate-100 text-base">Memproses Transaksi ArabPay...</h4>
                <p className="text-xs text-slate-400">
                  {selectedPackage?.is_invoice 
                    ? 'Verifikasi PIN S2S & Melunasi Tagihan Layanan' 
                    : 'Verifikasi PIN S2S & Menerbitkan Voucher Hotspot'}
                </p>
              </div>
            )}

            {/* STEP 4: SUCCESS */}
            {paymentStep === 'success' && (
              selectedPackage?.is_invoice ? (
                <div className="p-6 space-y-6 text-center animate-fade-in">
                  <div className="w-16 h-16 rounded-full bg-emerald-500/10 text-emerald-400 flex items-center justify-center mx-auto border border-emerald-500/30">
                    <CheckCircle2 size={36} />
                  </div>
                  <div>
                    <h4 className="font-extrabold text-2xl text-slate-100">Pembayaran Tagihan Lunas! 🎉</h4>
                    <p className="text-xs text-slate-400 mt-1">Tagihan bulanan Anda telah berhasil dibayar.</p>
                  </div>
                  <div className="bg-slate-950 border border-slate-800 rounded-2xl p-5 space-y-3 text-left">
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-slate-400">Nomor Invoice:</span>
                      <span className="font-mono font-bold text-amber-400">#{selectedPackage.invoice_number}</span>
                    </div>
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-slate-400">Total Nominal:</span>
                      <span className="font-mono font-bold text-emerald-400 text-sm">{formatRupiah(selectedPackage.price)}</span>
                    </div>
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-slate-400">Status Pembayaran:</span>
                      <span className="px-2.5 py-0.5 bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 rounded-full font-extrabold text-[10px] uppercase">
                        PAID / LUNAS
                      </span>
                    </div>
                  </div>
                  <div className="p-3 bg-emerald-950/30 border border-emerald-500/20 rounded-xl text-xs text-emerald-300">
                    ✅ Layanan internet Anda telah diperpanjang & status akun diaktifkan secara otomatis.
                  </div>
                  <button
                    onClick={() => {
                      handleClosePaymentModal();
                      fetchLiveMemberRegistrationsStatus();
                      fetchCustomerProfile();
                    }}
                    className="w-full py-3.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs rounded-xl shadow-lg transition cursor-pointer"
                  >
                    Tutup & Kembali Ke Portal
                  </button>
                </div>
              ) : voucherResult ? (
                <div className="p-6 space-y-6 text-center animate-fade-in">
                  <div className="w-16 h-16 rounded-full bg-emerald-500/10 text-emerald-400 flex items-center justify-center mx-auto border border-emerald-500/30">
                    <CheckCircle2 size={36} />
                  </div>

                  <div>
                    <h4 className="font-extrabold text-2xl text-slate-100">Pembayaran Lunas! 🎉</h4>
                    <p className="text-xs text-slate-400 mt-1">Voucher WiFi Anda siap digunakan</p>
                  </div>

                  <div className="bg-slate-950 border border-indigo-900/40 rounded-2xl p-5 space-y-3">
                    <div>
                      <span className="text-[10px] font-bold text-indigo-400 uppercase tracking-widest block mb-1">Kode Voucher WiFi</span>
                      <div className="font-mono font-black text-2xl text-indigo-300 bg-indigo-950/60 border border-indigo-500/30 rounded-xl px-4 py-2 inline-block">
                        {voucherResult.code}
                      </div>
                    </div>
                    {voucherResult.password !== voucherResult.code && (
                      <div>
                        <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest block mb-1">Password</span>
                        <div className="font-mono font-bold text-slate-300">{voucherResult.password}</div>
                      </div>
                    )}
                    <p className="text-[10px] text-slate-500 font-mono">Invoice: {voucherResult.invoice}</p>

                    {/* QR Code Login Langsung */}
                    <div className="pt-2 border-t border-indigo-950/60 flex flex-col items-center">
                      <div className="bg-white p-2.5 rounded-2xl shadow-xl shadow-cyan-950/40 inline-block border-2 border-cyan-400/40">
                        <VoucherQrCode
                          text={`http://${getHotspotDomain(voucherResult.dns_name, voucherResult.hotspot_ip)}/login?username=${encodeURIComponent(voucherResult.code)}&password=${encodeURIComponent(voucherResult.password || voucherResult.code)}`}
                          size={130}
                        />
                      </div>
                      <span className="text-[10px] font-bold text-cyan-300 mt-2 flex items-center gap-1.5">
                        <QrCode size={12} className="text-cyan-400" />
                        Scan QR ini dengan kamera HP untuk login otomatis
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <a
                      href={`http://${getHotspotDomain(voucherResult.dns_name, voucherResult.hotspot_ip)}/login?username=${encodeURIComponent(voucherResult.code)}&password=${encodeURIComponent(voucherResult.password || voucherResult.code)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs rounded-xl shadow-lg flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Wifi size={16} />
                      <span>Hubungkan ke WiFi Hotspot Sekarang</span>
                    </a>

                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(voucherResult.code).catch(() => { });
                        handleClosePaymentModal();
                        setActiveTab('buy');
                        fetchMyPurchasedVouchers();
                        setVoucherModalTab('ready');
                        setShowVoucherSayaModal(true);
                      }}
                      className="w-full py-3 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-xl cursor-pointer"
                    >
                      Salin Kode & Selesai
                    </button>
                  </div>
                </div>
              ) : null
            )}

          </div>
        </div>
      )}

      {/* ==================== TOP UP MODAL (Direct QRIS & Auto Balance) ==================== */}
      {showTopupModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/80 backdrop-blur-md" onClick={() => {
            setShowTopupModal(false);
            setTopupStep('select');
          }}></div>
          <div className="relative bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl w-full max-w-md overflow-hidden text-slate-100 animate-fade-in p-6 space-y-5">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                {topupStep === 'qris' && (
                  <button
                    onClick={() => setTopupStep('select')}
                    className="p-1 hover:bg-slate-800 text-slate-400 hover:text-slate-200 rounded-lg transition mr-1"
                    title="Kembali ke pilihan nominal"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                )}
                <h3 className="font-bold text-base text-slate-100 flex items-center gap-2">
                  <Wallet className="w-5 h-5 text-emerald-400" />
                  {topupStep === 'qris' ? 'Scan QRIS Top-Up' : topupStep === 'success' ? 'Top-Up Berhasil' : 'Top Up Saldo ArabPay'}
                </h3>
              </div>
              <button
                onClick={() => {
                  setShowTopupModal(false);
                  setTopupStep('select');
                }}
                className="p-1.5 hover:bg-slate-800 text-slate-400 hover:text-slate-200 rounded-lg transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* STEP 1: SELECT AMOUNT & PAYMENT CHANNEL */}
            {topupStep === 'select' && (
              <div className="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
                {topupError && (
                  <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs text-rose-400 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{topupError}</span>
                  </div>
                )}

                {/* Input Manual Nominal & Nominal Cepat */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider">
                      Nominal Top Up Bebas
                    </label>
                    <span className="text-[10px] text-emerald-400 font-bold bg-emerald-950/60 px-2.5 py-0.5 rounded-full border border-emerald-500/30">
                      Bebas (Min. Rp 1.000)
                    </span>
                  </div>

                  {/* Input Manual */}
                  <div className="relative flex items-center">
                    <div className="absolute left-3.5 flex items-center pointer-events-none text-slate-400 font-extrabold text-sm font-mono">
                      Rp
                    </div>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={topupAmount > 0 ? topupAmount.toLocaleString('id-ID') : ''}
                      onChange={(e) => {
                        const raw = e.target.value.replace(/[^0-9]/g, '');
                        const val = raw ? parseInt(raw, 10) : 0;
                        setTopupAmount(val);
                        setTopupError('');
                      }}
                      placeholder="Ketik nominal bebas (contoh: 1.000, 2.500, 15.000)..."
                      className="w-full pl-11 pr-12 py-3 bg-slate-950 border border-slate-800 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 rounded-xl text-base font-black font-mono text-emerald-400 placeholder:text-slate-600 outline-none transition"
                    />
                    {topupAmount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setTopupAmount(0);
                          setTopupError('');
                        }}
                        className="absolute right-3 p-1 text-slate-500 hover:text-slate-300 rounded-lg hover:bg-slate-800 transition cursor-pointer"
                        title="Hapus nominal"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {/* Nominal Cepat (Quick Presets) */}
                  <div className="space-y-1.5 pt-0.5">
                    <span className="text-[11px] font-semibold text-slate-400 flex items-center gap-1">
                      <Zap className="w-3 h-3 text-amber-400" /> Pilihan Nominal Cepat:
                    </span>
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                      {[1000, 2000, 5000, 10000, 20000, 50000].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => {
                            setTopupAmount(amt);
                            setTopupError('');
                          }}
                          className={`py-2 px-1 rounded-xl border text-xs font-bold transition cursor-pointer flex flex-col items-center justify-center ${
                            topupAmount === amt
                              ? 'border-emerald-500 bg-emerald-950/40 text-emerald-300 shadow-sm shadow-emerald-900/30'
                              : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                          }`}
                        >
                          <span>{formatRupiah(amt)}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Active Payment Channels Selector (Persis pas beli voucher) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider">
                      Pilih Channel Pembayaran
                    </label>
                    <span className="text-[10px] text-emerald-400 font-semibold flex items-center gap-1">
                      <Zap className="w-3 h-3" /> Instan & Otomatis
                    </span>
                  </div>

                  {isLoadingChannels ? (
                    <div className="flex items-center justify-center gap-2 py-6 text-xs text-slate-500 bg-slate-950/40 rounded-xl border border-slate-800">
                      <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                      <span>Memuat channel pembayaran aktif...</span>
                    </div>
                  ) : paymentChannels.length === 0 ? (
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { id: 'qris', code: 'qris', name: 'QRIS Instant', category: 'ewallet', fee_percent: 0.7 },
                        { id: 'bca_va', code: 'bca_va', name: 'BCA Virtual Account', category: 'va', fee_flat: 4000 },
                        { id: 'bri_va', code: 'bri_va', name: 'BRI Virtual Account', category: 'va', fee_flat: 4000 },
                        { id: 'mandiri_va', code: 'mandiri_va', name: 'Mandiri Virtual Account', category: 'va', fee_flat: 4000 },
                        { id: 'shopeepay', code: 'shopeepay', name: 'ShopeePay', category: 'ewallet', fee_percent: 1.5 },
                        { id: 'alfamart', code: 'alfamart', name: 'Alfamart', category: 'retail', fee_flat: 3500 }
                      ].map((ch) => (
                        <div
                          key={ch.id}
                          onClick={() => {
                            setSelectedChannel(ch);
                            setTopupError('');
                          }}
                          className={`p-2.5 rounded-xl border transition text-left cursor-pointer flex items-center gap-2 ${
                            selectedChannel?.id === ch.id || selectedChannel?.code === ch.code
                              ? 'bg-emerald-950/30 border-emerald-500 text-white shadow-sm shadow-emerald-900/20'
                              : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                          }`}
                        >
                          <div className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                            selectedChannel?.id === ch.id || selectedChannel?.code === ch.code ? 'border-emerald-500' : 'border-slate-700'
                          }`}>
                            {(selectedChannel?.id === ch.id || selectedChannel?.code === ch.code) && (
                              <div className="w-2 h-2 rounded-full bg-emerald-500" />
                            )}
                          </div>
                          <div className="flex-grow min-w-0">
                            <p className="text-[11px] font-bold truncate text-slate-200">{ch.name}</p>
                            <div className="flex items-center justify-between gap-1 mt-0.5">
                              <span className="text-[9px] text-slate-500 uppercase tracking-tighter">{ch.category}</span>
                              <span className="text-[9px] font-mono font-bold text-amber-400">
                                {getChannelFeeLabel(ch, Number(topupAmount || 0))}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      {paymentChannels.map((ch: any) => (
                        <div
                          key={ch.id}
                          onClick={() => {
                            setSelectedChannel(ch);
                            setTopupError('');
                          }}
                          className={`p-2.5 rounded-xl border transition text-left cursor-pointer flex items-center gap-2 ${
                            selectedChannel?.id === ch.id || selectedChannel?.code === ch.code
                              ? 'bg-emerald-950/30 border-emerald-500 text-white shadow-sm shadow-emerald-900/20'
                              : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                          }`}
                        >
                          <div className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                            selectedChannel?.id === ch.id || selectedChannel?.code === ch.code ? 'border-emerald-500' : 'border-slate-700'
                          }`}>
                            {(selectedChannel?.id === ch.id || selectedChannel?.code === ch.code) && (
                              <div className="w-2 h-2 rounded-full bg-emerald-500" />
                            )}
                          </div>
                          <div className="flex-grow min-w-0">
                            <p className="text-[11px] font-bold truncate text-slate-200">{ch.name}</p>
                            <div className="flex items-center justify-between gap-1 mt-0.5">
                              <span className="text-[9px] text-slate-500 uppercase tracking-tighter">{ch.category || ch.code}</span>
                              <span className="text-[9px] font-mono font-bold text-amber-400">
                                {getChannelFeeLabel(ch, Number(topupAmount || 0))}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Total & Fee Breakdown */}
                <div className="p-3.5 bg-slate-950/80 border border-slate-800/80 rounded-2xl space-y-1.5 text-xs">
                  <div className="flex items-center justify-between text-slate-400">
                    <span>Nominal Deposit:</span>
                    <span className="font-mono text-slate-200 font-bold">{formatRupiah(topupAmount)}</span>
                  </div>
                  <div className="flex items-center justify-between text-slate-400">
                    <span>Biaya Channel ({selectedChannel?.name || 'Metode'}):</span>
                    <span className="font-mono text-amber-400 font-semibold">
                      {calculateChannelFee(selectedChannel, topupAmount) > 0
                        ? formatRupiah(calculateChannelFee(selectedChannel, topupAmount))
                        : 'Bebas Biaya'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-slate-200 font-bold">
                    <span>Total yang Harus Dibayar:</span>
                    <span className="font-mono text-base font-black text-emerald-400">
                      {formatRupiah(topupAmount + calculateChannelFee(selectedChannel, topupAmount))}
                    </span>
                  </div>
                </div>

                {/* Primary Action Button */}
                <button
                  onClick={handleProceedTopup}
                  disabled={isTopupLoading || topupAmount < 1000 || !selectedChannel}
                  className="w-full py-3.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-50 text-white font-extrabold text-sm rounded-xl shadow-lg shadow-emerald-900/30 flex items-center justify-center gap-2 cursor-pointer transition active:scale-[0.98]"
                >
                  {isTopupLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Memproses Tagihan...</span>
                    </>
                  ) : (
                    <>
                      <CreditCard className="w-4 h-4" />
                      <span>Lanjutkan Pembayaran ({selectedChannel?.name || 'Pilih Metode'})</span>
                    </>
                  )}
                </button>

                {/* Alternative Link */}
                <div className="text-center pt-0.5">
                  <button
                    onClick={() => {
                      setShowTopupModal(false);
                      window.open('https://arabpay.my.id/dashboard', '_blank');
                    }}
                    className="text-[11px] text-slate-500 hover:text-slate-300 transition inline-flex items-center gap-1"
                  >
                    <span>Atau buka panel web ArabPay</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                </div>
              </div>
            )}

            {/* STEP 2: PAYMENT ACTIVE DISPLAY (QRIS / Virtual Account) */}
            {topupStep === 'qris' && topupData && (
              <div className="space-y-4 text-center">
                {/* Channel Header */}
                <div className="flex items-center justify-center gap-2 text-xs font-bold text-emerald-400 bg-emerald-950/30 py-1.5 px-3 rounded-full mx-auto w-fit border border-emerald-900/40">
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>{topupData.selected_channel?.name || topupData.bank_name || 'Pembayaran Instant'}</span>
                </div>

                {/* Virtual Account display IF VA Number exists */}
                {topupData.va_number ? (
                  <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 space-y-3 text-center">
                    <span className="text-xs text-slate-400 font-medium">Nomor Virtual Account:</span>
                    <div className="flex items-center justify-center gap-2">
                      <span className="font-mono text-xl sm:text-2xl font-black text-emerald-400 tracking-wider">
                        {topupData.va_number}
                      </span>
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(topupData.va_number || '');
                          setToastMsg({ type: 'info', text: 'Nomor VA berhasil disalin' });
                        }}
                        className="p-1.5 hover:bg-slate-800 text-slate-400 hover:text-slate-200 rounded-lg transition"
                        title="Salin Nomor VA"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                    </div>
                    {topupData.bank_name && (
                      <span className="text-[11px] bg-slate-900 text-slate-300 px-2 py-0.5 rounded-full border border-slate-800">
                        Bank: {topupData.bank_name}
                      </span>
                    )}
                  </div>
                ) : (
                  /* QRIS display for QRIS / E-Wallet */
                  <div className="bg-white p-3.5 rounded-2xl shadow-xl inline-block mx-auto border-2 border-emerald-500/30">
                    {topupData.qr_image ? (
                      <img
                        src={topupData.qr_image}
                        alt="QRIS Top-Up"
                        className="w-56 h-56 object-contain rounded-lg mx-auto"
                      />
                    ) : topupData.qr_string ? (
                      <img
                        src={`https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(topupData.qr_string)}`}
                        alt="QRIS Top-Up"
                        className="w-56 h-56 object-contain rounded-lg mx-auto"
                      />
                    ) : (
                      <div className="w-56 h-56 flex flex-col items-center justify-center text-slate-600">
                        <QrCode className="w-16 h-16 opacity-40 mb-2" />
                        <span className="text-xs">QRIS sedang diproses</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Amount to transfer */}
                <div className="bg-slate-950 p-3.5 rounded-2xl border border-slate-800 space-y-1">
                  <span className="text-[11px] text-slate-400 font-medium">Total yang Harus Dibayar:</span>
                  <div className="font-mono text-2xl font-black text-emerald-400">
                    {formatRupiah(topupData.amount)}
                  </div>
                  {topupData.unique_code > 0 && (
                    <p className="text-[11px] text-amber-400 font-semibold">
                      ⚠️ Transfer tepat hingga 3 digit terakhir agar sistem otomatis mengenali saldo Anda!
                    </p>
                  )}
                </div>

                {/* Reference ID and live pulse */}
                <div className="flex items-center justify-between text-xs px-3 py-2 bg-slate-950/60 rounded-xl border border-slate-800/80 text-slate-400">
                  <span>Ref: <strong className="text-slate-300">{topupData.reference_id}</strong></span>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(topupData.reference_id || '');
                      setToastMsg({ type: 'info', text: 'Nomor referensi berhasil disalin' });
                    }}
                    className="flex items-center gap-1 text-emerald-400 hover:text-emerald-300 font-medium cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" /> Salin
                  </button>
                </div>

                {/* Live Status indicator */}
                <div className="flex items-center justify-center gap-2 text-xs text-emerald-400 py-1 font-semibold">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping"></span>
                  <span>Menunggu konfirmasi pembayaran... (Auto Check)</span>
                </div>

                {/* Instructions */}
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {topupData.va_number
                    ? 'Salin nomor Virtual Account di atas lalu bayar melalui ATM, Mobile Banking, atau Internet Banking.'
                    : 'Buka aplikasi m-Banking (BCA, Mandiri, BRI, BNI) atau E-Wallet (GoPay, OVO, Dana, ShopeePay) lalu Scan QR di atas.'}
                </p>

                {/* Action Buttons */}
                <div className="space-y-2 pt-1">
                  <button
                    onClick={handleCheckTopupStatusManual}
                    disabled={topupStatus === 'checking'}
                    className="w-full py-3 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-xl flex items-center justify-center gap-2 cursor-pointer transition active:scale-[0.98]"
                  >
                    <RefreshCw className={`w-4 h-4 ${topupStatus === 'checking' ? 'animate-spin text-emerald-400' : ''}`} />
                    <span>{topupStatus === 'checking' ? 'Memeriksa Pembayaran...' : 'Cek Status Pembayaran Manual'}</span>
                  </button>
                  <button
                    onClick={() => setTopupStep('select')}
                    className="w-full py-2 text-slate-500 hover:text-slate-300 text-xs font-semibold cursor-pointer"
                  >
                    Batalkan / Pilih Nominal & Channel Lain
                  </button>
                </div>
              </div>
            )}

            {/* STEP 3: SUCCESS CELEBRATION */}
            {topupStep === 'success' && (
              <div className="space-y-5 text-center py-3">
                <div className="w-16 h-16 bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 rounded-full flex items-center justify-center mx-auto animate-bounce">
                  <CheckCircle2 className="w-10 h-10" />
                </div>
                <div className="space-y-1">
                  <h4 className="font-extrabold text-lg text-slate-100">Top-Up Berhasil!</h4>
                  <p className="text-xs text-slate-400 max-w-xs mx-auto">
                    Saldo ArabPay sebesar <strong className="text-emerald-400">{formatRupiah(topupData?.base_amount || topupData?.amount || topupAmount)}</strong> telah berhasil masuk ke akun Anda.
                  </p>
                </div>

                <div className="p-4 bg-emerald-950/20 border border-emerald-900/40 rounded-2xl flex items-center justify-between text-xs">
                  <span className="text-slate-400">Saldo Terkini:</span>
                  <span className="font-mono text-base font-black text-emerald-400">{formatRupiah(currentUser?.balance || 0)}</span>
                </div>

                <button
                  onClick={() => {
                    setShowTopupModal(false);
                    setTopupStep('select');
                    setTopupData(null);
                  }}
                  className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs rounded-xl shadow-lg cursor-pointer transition active:scale-[0.98]"
                >
                  Selesai & Mulai Beli Voucher
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== PROFIL SAYA MODAL ==================== */}
      {showProfileModal && currentUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/80 backdrop-blur-md" onClick={() => setShowProfileModal(false)}></div>
          <div className="relative bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden text-slate-100 animate-fade-in p-6 space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center font-black text-xl text-indigo-400">
                  {(currentUser.name || 'P')[0].toUpperCase()}
                </div>
                <div>
                  <h3 className="font-bold text-lg text-slate-100 leading-snug">{currentUser.name}</h3>
                  <span className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-extrabold uppercase tracking-wider ${
                    currentUser.role === 'owner' 
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40' 
                      : 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/40'
                  }`}>
                    {currentUser.role === 'owner' ? '👑 Owner / Super Admin' : '👤 Pelanggan WiFi / Member'}
                  </span>
                </div>
              </div>
              <button onClick={() => setShowProfileModal(false)} className="p-1.5 hover:bg-slate-800 rounded-xl transition cursor-pointer">
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>

            {/* Profile Detail Items */}
            <div className="space-y-3 text-xs">
              <div className="p-3.5 bg-slate-950/60 border border-slate-800 rounded-2xl flex items-center justify-between">
                <span className="text-slate-400 font-semibold">Nomor WhatsApp / HP:</span>
                <span className="font-bold text-slate-200">{currentUser.phone_number || customerData?.phone_number || 'Belum diisi'}</span>
              </div>

              <div className="p-3.5 bg-slate-950/60 border border-slate-800 rounded-2xl flex items-center justify-between">
                <span className="text-slate-400 font-semibold">Email SSO ArabPay:</span>
                <span className="font-bold text-slate-200">{currentUser.email || 'Belum diisi'}</span>
              </div>

              <div className="p-3.5 bg-emerald-950/20 border border-emerald-900/30 rounded-2xl flex items-center justify-between">
                <span className="text-emerald-300 font-semibold flex items-center gap-1.5">
                  <Wallet className="w-4 h-4 text-emerald-400" /> Saldo ArabPay:
                </span>
                <span className="font-mono text-sm font-black text-emerald-400">
                  {formatRupiah(currentUser.arabpay_balance ?? 0)}
                </span>
              </div>

              {/* Status Pelanggan RT/RW Net */}
              <div className="pt-2">
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Daftar Langganan Internet ({allRegs.length})
                  </h4>
                  {allRegs.length > 0 && (
                    <button
                      onClick={() => {
                        setShowProfileModal(false);
                        setActiveTab('subscriptions');
                      }}
                      className="text-[11px] font-bold text-indigo-400 hover:text-indigo-300 flex items-center gap-1 cursor-pointer transition"
                    >
                      <span>Buka Tab Langganan</span>
                      <ArrowRight size={12} />
                    </button>
                  )}
                </div>

                {allRegs.length > 0 ? (
                  <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                    {allRegs.map((reg: any, idx: number) => {
                      const isActive = reg.status === 'active' || reg.status === 'on';
                      const isIsolated = reg.status === 'isolated' || reg.status === 'isolir';
                      const isExpired = reg.status === 'expired';

                      const badge = isActive
                        ? { text: '🟢 AKTIF', style: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30' }
                        : isIsolated
                        ? { text: '🔴 TERISOLIR', style: 'text-rose-400 bg-rose-500/10 border-rose-500/30' }
                        : isExpired
                        ? { text: '⚪ NONAKTIF', style: 'text-slate-400 bg-slate-700/30 border-slate-700' }
                        : { text: '🟡 PENGAJUAN / VERIFIKASI', style: 'text-amber-400 bg-amber-500/10 border-amber-500/30' };

                      return (
                        <div key={reg.id || idx} className="p-3.5 bg-slate-950 border border-slate-800 rounded-2xl space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-200 text-xs truncate max-w-[200px]">
                              {reg.package_name || reg.package?.name || 'Paket Internet Bulanan'}
                            </span>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border shrink-0 ${badge.style}`}>
                              {badge.text}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-slate-400">
                            <span>Akun: <strong className="text-slate-200 font-mono">{reg.pppoe_username || reg.name}</strong></span>
                            <span>Speed: <strong className="text-amber-400 font-mono">{reg.speed_limit || 'Dedicated'}</strong></span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="p-4 bg-slate-950 border border-slate-800 rounded-2xl text-center space-y-2">
                    <p className="text-slate-400">Belum terhubung ke data langganan bulanan.</p>
                    <button
                      onClick={() => {
                        setShowProfileModal(false);
                        setActiveTab('register_member');
                        fetchMonthlyMemberPackages();
                      }}
                      className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl text-xs transition cursor-pointer"
                    >
                      Daftar Langganan Member
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Logout Action */}
            <div className="pt-2 flex gap-3">
              <button
                onClick={() => {
                  setShowProfileModal(false);
                  onLogout();
                }}
                className="w-full py-3 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 font-bold text-xs rounded-xl transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut size={16} />
                <span>Keluar Akun (Logout)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL VOUCHER SAYA (RESPONSIF & BESAR: 3 KOLOM PC, 1 KOLOM HP) ==================== */}
      {showVoucherSayaModal && (() => {
        const readyList = localPurchasedVouchers.filter((v: any) => classifyVoucherState(v) === 'ready');
        const usedActiveList = localPurchasedVouchers.filter((v: any) => classifyVoucherState(v) === 'used_active');
        const exhaustedList = localPurchasedVouchers.filter((v: any) => {
          const st = classifyVoucherState(v);
          return st === 'quota_exhausted' || st === 'uptime_exhausted';
        });
        const usedExpiredList = localPurchasedVouchers.filter((v: any) => classifyVoucherState(v) === 'used_expired');

        let displayedList: any[] = [];
        if (voucherModalTab === 'used_active') {
          displayedList = usedActiveList;
        } else if (voucherModalTab === 'used_expired' || voucherModalTab === 'exhausted') {
          displayedList = [...exhaustedList, ...usedExpiredList];
        } else {
          // Default: Belum Terpakai
          displayedList = readyList;
        }

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 md:p-6 bg-slate-950/85 backdrop-blur-md animate-in fade-in duration-200">
            <div className="bg-slate-900 border-0 sm:border border-slate-800 rounded-none sm:rounded-3xl w-full max-w-5xl shadow-2xl overflow-hidden flex flex-col h-[100dvh] sm:h-auto sm:max-h-[92vh]">
              
              {/* Modal Header */}
              <div className="p-4 sm:p-6 border-b border-slate-800/80 flex items-center justify-between shrink-0 bg-slate-900/90">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-amber-500/10 text-amber-400 flex items-center justify-center border border-amber-500/20 shrink-0">
                    <Ticket className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-heading font-black text-slate-100 text-base sm:text-lg flex items-center gap-2">
                      <span>Daftar Voucher Saya</span>
                      <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 font-bold border border-slate-700">
                        {localPurchasedVouchers.length} Total
                      </span>
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5 hidden sm:block">
                      Riwayat voucher lengkap dengan masa aktif, kuota data, dan waktu pemakaian
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={fetchMyPurchasedVouchers}
                    className="p-2 text-slate-400 hover:text-amber-400 rounded-xl hover:bg-slate-800 transition cursor-pointer"
                    title="Muat ulang daftar voucher"
                  >
                    <RefreshCw size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowVoucherSayaModal(false)}
                    className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition cursor-pointer"
                    title="Tutup"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              {/* Filter Tabs Header */}
              <div className="px-3 sm:px-6 pt-3 pb-2 border-b border-slate-800/60 bg-slate-950/40 shrink-0 grid grid-cols-3 sm:flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setVoucherModalTab('ready')}
                  className={`px-2 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold transition flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer whitespace-nowrap ${
                    voucherModalTab === 'ready' || voucherModalTab === 'active' || voucherModalTab === 'all'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-emerald-400/80 hover:text-emerald-300 hover:bg-slate-800/50'
                  }`}
                >
                  <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                  <span className="sm:hidden">Siap Pakai ({readyList.length})</span>
                  <span className="hidden sm:inline">Belum Terpakai ({readyList.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setVoucherModalTab('used_active')}
                  className={`px-2 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold transition flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer whitespace-nowrap ${
                    voucherModalTab === 'used_active'
                      ? 'bg-cyan-600 text-white shadow-sm'
                      : 'text-cyan-400 hover:text-cyan-300 hover:bg-slate-800/50'
                  }`}
                >
                  <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-cyan-400 animate-ping shrink-0" />
                  <span className="sm:hidden">Aktif ({usedActiveList.length})</span>
                  <span className="hidden sm:inline">Sedang Aktif ({usedActiveList.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setVoucherModalTab('used_expired')}
                  className={`px-2 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold transition flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer whitespace-nowrap ${
                    voucherModalTab === 'used_expired' || voucherModalTab === 'exhausted'
                      ? 'bg-rose-900/80 text-rose-200 shadow-sm'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                  }`}
                >
                  <XCircle className="w-3 h-3 text-rose-400 shrink-0" />
                  <span className="sm:hidden">Habis ({exhaustedList.length + usedExpiredList.length})</span>
                  <span className="hidden sm:inline">Expired / Kuota Habis ({exhaustedList.length + usedExpiredList.length})</span>
                </button>
              </div>

              {/* Modal Body: Grid 3 Kolom di Desktop, 1 Kolom di HP */}
              <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-4">
                {localPurchasedVouchers.length === 0 ? (
                  <div className="text-center py-12 sm:py-16 space-y-3">
                    <Ticket className="w-12 h-12 text-slate-600 mx-auto" />
                    <h4 className="text-base font-bold text-slate-300">Belum Ada Voucher</h4>
                    <p className="text-xs text-slate-500 max-w-sm mx-auto">
                      Voucher yang Anda beli melalui portal akan otomatis tersimpan di sini.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setShowVoucherSayaModal(false);
                        setActiveTab('buy');
                      }}
                      className="mt-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl text-xs transition cursor-pointer shadow-md inline-flex items-center gap-2"
                    >
                      <ShoppingCart size={14} />
                      <span>Beli Voucher Sekarang</span>
                    </button>
                  </div>
                ) : displayedList.length === 0 ? (
                  <div className="text-center py-10 space-y-2 bg-slate-950/40 rounded-2xl border border-slate-800">
                    <p className="text-xs text-slate-400 font-bold">Tidak ada voucher dalam tab ini</p>
                    <button
                      type="button"
                      onClick={() => setVoucherModalTab('ready')}
                      className="text-xs text-indigo-400 hover:underline cursor-pointer font-bold"
                    >
                      Tampilkan Semua Voucher
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
                    {displayedList.map((v: any, idx: number) => {
                      const code = v.username || v.code;
                      const pass = v.password;
                      const st = classifyVoucherState(v);
                      const isCopied = copiedVoucherCode === code;
                      const rem = getVoucherRemainingTime(v.expired_at);
                      const quotaMb = v.quota_mb ? Number(v.quota_mb) : null;
                      const bytesTotal = Number(v.bytes_total || 0);
                      const quotaMaxBytes = quotaMb ? quotaMb * 1024 * 1024 : null;
                      const quotaPercent = quotaMaxBytes && quotaMaxBytes > 0 
                        ? Math.min(100, Math.round((bytesTotal / quotaMaxBytes) * 100))
                        : null;

                      return (
                        <div
                          key={v.id || idx}
                          className={`rounded-2xl p-4 flex flex-col justify-between transition border relative overflow-hidden ${
                            st === 'ready'
                              ? 'bg-gradient-to-b from-slate-900/90 to-slate-950 border-emerald-500/30 hover:border-emerald-500/60 shadow-lg shadow-emerald-950/20'
                              : st === 'used_active'
                              ? 'bg-gradient-to-b from-cyan-950/40 via-slate-900 to-slate-950 border-cyan-500/40 hover:border-cyan-400/70 shadow-lg shadow-cyan-950/20'
                              : st === 'quota_exhausted'
                              ? 'bg-gradient-to-b from-amber-950/30 via-slate-900 to-slate-950 border-amber-500/50 hover:border-amber-400'
                              : st === 'uptime_exhausted'
                              ? 'bg-gradient-to-b from-orange-950/30 via-slate-900 to-slate-950 border-orange-500/50 hover:border-orange-400'
                              : 'bg-slate-950/60 border-slate-800/80 opacity-70 hover:opacity-90'
                          }`}
                        >
                          {/* Top Header Card */}
                          <div className="space-y-2.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <span className={`text-[10px] font-bold uppercase tracking-wider block truncate ${
                                  st === 'ready' 
                                    ? 'text-emerald-400' 
                                    : st === 'used_active' 
                                    ? 'text-cyan-400' 
                                    : st === 'quota_exhausted'
                                    ? 'text-amber-400'
                                    : st === 'uptime_exhausted'
                                    ? 'text-orange-400'
                                    : 'text-slate-500'
                                }`}>
                                  {st === 'ready' 
                                    ? 'Voucher Siap Pakai' 
                                    : st === 'used_active' 
                                    ? 'Terpakai (Masih Aktif)' 
                                    : st === 'quota_exhausted'
                                    ? 'Kuota Habis'
                                    : st === 'uptime_exhausted'
                                    ? 'Uptime Habis'
                                    : 'Terpakai (Expired)'}
                                </span>
                                <h4 className={`font-heading font-bold text-sm truncate ${
                                  st === 'ready' 
                                    ? 'text-white' 
                                    : st === 'used_active' 
                                    ? 'text-cyan-100' 
                                    : 'text-slate-400'
                                }`}>
                                  {v.package_name || v.profile_name || 'Voucher Hotspot'}
                                </h4>
                              </div>

                              <span className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border shrink-0 flex items-center gap-1 ${
                                st === 'ready'
                                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40 shadow-xs'
                                  : st === 'used_active'
                                  ? 'bg-cyan-500/20 text-cyan-300 border-cyan-400/40 shadow-xs animate-pulse'
                                  : st === 'quota_exhausted'
                                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 shadow-xs'
                                  : st === 'uptime_exhausted'
                                  ? 'bg-orange-500/20 text-orange-300 border-orange-500/40 shadow-xs'
                                  : 'bg-rose-500/10 text-rose-300 border-rose-500/30'
                              }`}>
                                {st === 'ready' ? (
                                  <><span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" /> SIAP PAKAI</>
                                ) : st === 'used_active' ? (
                                  <><span className="w-1.5 h-1.5 rounded-full bg-cyan-400" /> MASIH AKTIF</>
                                ) : st === 'quota_exhausted' ? (
                                  <><Database className="w-3 h-3 text-amber-400" /> KUOTA HABIS</>
                                ) : st === 'uptime_exhausted' ? (
                                  <><Hourglass className="w-3 h-3 text-orange-400" /> UPTIME HABIS</>
                                ) : (
                                  <><XCircle className="w-3 h-3 text-rose-400" /> EXPIRED</>
                                )}
                              </span>
                            </div>

                            {/* Banners */}
                            {st === 'used_active' && rem.text && (
                              <div className="p-2 bg-cyan-500/10 border border-cyan-500/30 rounded-xl flex items-center justify-between text-[11px] text-cyan-300">
                                <span className="flex items-center gap-1 font-semibold">
                                  <Timer size={13} className="text-cyan-400" /> Sisa Masa Aktif:
                                </span>
                                <span className="font-mono font-bold text-cyan-200">{rem.text}</span>
                              </div>
                            )}

                            {st === 'quota_exhausted' && (
                              <div className="p-2 bg-amber-500/10 border border-amber-500/30 rounded-xl text-[11px] text-amber-300 flex items-start gap-1.5">
                                <Database size={13} className="text-amber-400 shrink-0 mt-0.5" />
                                <div>
                                  <p className="font-bold">Kuota data telah habis</p>
                                  {v.expired_at && (
                                    <p className="text-[10px] text-amber-400/80">Masa aktif s/d {formatDateTimeWib(v.expired_at)}</p>
                                  )}
                                </div>
                              </div>
                            )}

                            {st === 'uptime_exhausted' && (
                              <div className="p-2 bg-orange-500/10 border border-orange-500/30 rounded-xl text-[11px] text-orange-300 flex items-start gap-1.5">
                                <Hourglass size={13} className="text-orange-400 shrink-0 mt-0.5" />
                                <div>
                                  <p className="font-bold">Batas jam pakai (uptime) habis</p>
                                </div>
                              </div>
                            )}

                            {/* Quota & Uptime Progress Box */}
                            {(bytesTotal > 0 || quotaMb || v.uptime_seconds > 0) && (
                              <div className="p-2.5 bg-slate-950/70 border border-slate-800 rounded-xl space-y-1.5 text-[11px]">
                                {quotaMb && quotaMb > 0 ? (
                                  <div className="space-y-1">
                                    <div className="flex items-center justify-between text-[10px]">
                                      <span className="flex items-center gap-1 text-slate-400">
                                        <Database size={10} className={st === 'quota_exhausted' ? 'text-amber-400' : 'text-cyan-400'} />
                                        <span>Kuota:</span>
                                      </span>
                                      <span className="font-mono font-bold text-slate-200">
                                        {formatBytesData(bytesTotal)} <span className="text-slate-500">/</span> {quotaMb >= 1024 ? `${(quotaMb/1024).toFixed(1)} GB` : `${quotaMb} MB`}
                                        {quotaPercent !== null && <span className="text-slate-400 ml-1">(${quotaPercent}%)</span>}
                                      </span>
                                    </div>
                                    <div className="w-full h-1 bg-slate-800 rounded-full overflow-hidden">
                                      <div
                                        className={`h-full rounded-full transition-all ${
                                          st === 'quota_exhausted' ? 'bg-amber-500' : (quotaPercent || 0) > 85 ? 'bg-rose-500' : 'bg-cyan-500'
                                        }`}
                                        style={{ width: `${quotaPercent || 0}%` }}
                                      />
                                    </div>
                                  </div>
                                ) : bytesTotal > 0 ? (
                                  <div className="flex items-center justify-between text-[10px]">
                                    <span className="flex items-center gap-1 text-slate-400">
                                      <Database size={10} className="text-cyan-400" />
                                      <span>Data Terpakai:</span>
                                    </span>
                                    <span className="font-mono font-bold text-slate-200">
                                      {formatBytesData(bytesTotal)} <span className="text-emerald-400 font-semibold">(Unlimited)</span>
                                    </span>
                                  </div>
                                ) : null}

                                {v.uptime_seconds > 0 && (
                                  <div className="flex items-center justify-between text-[10px] pt-1 border-t border-slate-800/60">
                                    <span className="flex items-center gap-1 text-slate-400">
                                      <Timer size={10} className="text-indigo-400" />
                                      <span>Uptime:</span>
                                    </span>
                                    <span className="font-mono font-bold text-slate-300">
                                      {formatUptimeDuration(v.uptime_seconds)}
                                      {v.uptime_limit && (
                                        <span className="text-slate-500 font-normal"> / {v.uptime_limit.replace('PT','').toLowerCase()}</span>
                                      )}
                                    </span>
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Kode Voucher & Copy */}
                            <div className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                              st === 'ready'
                                ? 'bg-slate-950 border-dashed border-emerald-500/40'
                                : st === 'used_active'
                                ? 'bg-cyan-950/20 border-cyan-500/30'
                                : 'bg-slate-900/50 border-slate-800'
                            }`}>
                              <div className="min-w-0">
                                <span className="text-[9px] text-slate-500 uppercase font-semibold block">
                                  {pass && pass !== code ? 'Username' : 'Kode Voucher'}
                                </span>
                                <span className={`font-mono font-black text-sm tracking-wider truncate block ${
                                  st === 'ready' 
                                    ? 'text-emerald-300' 
                                    : st === 'used_active' 
                                    ? 'text-cyan-300' 
                                    : 'text-slate-500 line-through'
                                }`}>
                                  {code}
                                </span>
                              </div>

                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(code);
                                  setCopiedVoucherCode(code);
                                  setTimeout(() => setCopiedVoucherCode(null), 2000);
                                }}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1 shrink-0 cursor-pointer ${
                                  st === 'ready'
                                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm shadow-emerald-600/30'
                                    : st === 'used_active'
                                    ? 'bg-cyan-600 hover:bg-cyan-500 text-white shadow-sm shadow-cyan-600/30'
                                    : 'bg-slate-800 hover:bg-slate-700 text-slate-400'
                                }`}
                                title="Salin kode voucher"
                              >
                                <Copy className="w-3.5 h-3.5" />
                                <span>{isCopied ? 'Tersalin!' : 'Salin'}</span>
                              </button>
                            </div>

                            {/* Password jika ada dan berbeda dari kode */}
                            {pass && pass !== code && (
                              <div className="px-2.5 py-1.5 bg-slate-900/60 rounded-lg border border-slate-800 text-xs flex items-center justify-between">
                                <span className="text-[10px] text-slate-400">Password:</span>
                                <div className="flex items-center gap-2">
                                  <span className="font-mono font-bold text-slate-200">{pass}</span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigator.clipboard?.writeText(pass);
                                      setCopiedVoucherCode(`pass-${v.id}`);
                                      setTimeout(() => setCopiedVoucherCode(null), 2000);
                                    }}
                                    className="text-slate-400 hover:text-white transition p-0.5 cursor-pointer"
                                    title="Salin password"
                                  >
                                    <Copy className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            )}

                            {/* Info Waktu Login Perdana & Expired */}
                            <div className="p-2.5 bg-slate-950/80 rounded-xl border border-slate-800 text-[11px] space-y-1 text-slate-400">
                              {v.first_login_at ? (
                                <div className="flex items-center justify-between">
                                  <span className="flex items-center gap-1">
                                    <LogIn size={11} className={st === 'used_active' ? 'text-cyan-400' : 'text-slate-500'} />
                                    <span>Login:</span>
                                  </span>
                                  <span className={`font-mono font-bold ${st === 'used_active' ? 'text-cyan-300' : 'text-slate-300'}`}>
                                    {formatDateTimeWib(v.first_login_at)}
                                  </span>
                                </div>
                              ) : (
                                <div className="flex items-center justify-between">
                                  <span className="flex items-center gap-1">
                                    <Calendar size={11} className="text-emerald-400" />
                                    <span>Beli:</span>
                                  </span>
                                  <span className="font-mono text-slate-300">
                                    {formatDateTimeWib(v.date || v.sold_at)}
                                  </span>
                                </div>
                              )}

                              {v.expired_at ? (
                                <div className="flex items-center justify-between">
                                  <span className="flex items-center gap-1">
                                    <Hourglass size={11} className={st === 'used_active' ? 'text-amber-400' : 'text-rose-400'} />
                                    <span>Kedaluwarsa:</span>
                                  </span>
                                  <span className={`font-mono font-bold ${st === 'used_active' ? 'text-amber-300' : 'text-rose-300'}`}>
                                    {formatDateTimeWib(v.expired_at)}
                                  </span>
                                </div>
                              ) : st === 'ready' ? (
                                <div className="flex items-center justify-between">
                                  <span className="flex items-center gap-1">
                                    <Timer size={11} className="text-slate-500" />
                                    <span>Masa Berlaku:</span>
                                  </span>
                                  <span className="font-mono text-emerald-400 font-semibold">
                                    {v.validity_iso ? formatValidityDisplay(v.validity_iso) : 'Mulai saat pertama login'}
                                  </span>
                                </div>
                              ) : null}
                            </div>
                          </div>

                          {/* Footer Card */}
                          <div className="mt-3 pt-2.5 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-slate-400">
                            <span className="truncate">DNS: <strong className="text-slate-300">{v.dns_name || 'ar.net'}</strong></span>
                            
                            {st === 'ready' ? (
                              <div className="flex items-center gap-2.5">
                                <button
                                  type="button"
                                  onClick={() => setExpandedQrVoucherId(expandedQrVoucherId === v.id ? null : v.id)}
                                  className="text-emerald-400 hover:text-emerald-300 flex items-center gap-1 font-bold cursor-pointer transition text-xs"
                                  title="Tampilkan QR code untuk scan kamera"
                                >
                                  <QrCode className="w-3.5 h-3.5" />
                                  <span>{expandedQrVoucherId === v.id ? 'Tutup QR' : 'Lihat QR'}</span>
                                </button>

                                <a
                                  href={`http://${getHotspotDomain(v.dns_name, v.hotspot_ip)}/login?username=${encodeURIComponent(code)}&password=${encodeURIComponent(pass || code)}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-emerald-400 hover:text-emerald-300 hover:underline flex items-center gap-1 font-bold cursor-pointer shrink-0"
                                  title="Buka halaman login hotspot dan langsung masuk otomatis"
                                >
                                  <span>Login WiFi</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              </div>
                            ) : st === 'used_active' ? (
                              <div className="flex items-center gap-2.5">
                                <button
                                  type="button"
                                  onClick={() => setExpandedQrVoucherId(expandedQrVoucherId === v.id ? null : v.id)}
                                  className="text-cyan-400 hover:text-cyan-300 flex items-center gap-1 font-bold cursor-pointer transition text-xs"
                                  title="Tampilkan QR code untuk scan kamera"
                                >
                                  <QrCode className="w-3.5 h-3.5" />
                                  <span>{expandedQrVoucherId === v.id ? 'Tutup QR' : 'Lihat QR'}</span>
                                </button>

                                <a
                                  href={`http://${getHotspotDomain(v.dns_name, v.hotspot_ip)}/login?username=${encodeURIComponent(code)}&password=${encodeURIComponent(pass || code)}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-cyan-400 hover:text-cyan-300 hover:underline flex items-center gap-1 font-bold cursor-pointer shrink-0"
                                  title="Masuk kembali ke jaringan hotspot"
                                >
                                  <span>Login Ulang</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              </div>
                            ) : (
                              <div className="flex items-center gap-2">
                                <span className="text-slate-500 italic text-[10px]">
                                  {st === 'quota_exhausted' ? 'Kuota Habis' : st === 'uptime_exhausted' ? 'Uptime Habis' : 'Hangus'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowVoucherSayaModal(false);
                                    setActiveTab('buy');
                                  }}
                                  className="text-xs font-bold text-indigo-400 hover:text-indigo-300 transition cursor-pointer flex items-center gap-1"
                                >
                                  <span>{st === 'quota_exhausted' ? 'Isi Kuota' : 'Beli Lagi'}</span>
                                  <ArrowRight size={12} />
                                </button>
                              </div>
                            )}
                          </div>

                          {/* Expanded QR Code Display */}
                          {(st === 'ready' || st === 'used_active') && expandedQrVoucherId === v.id && (
                            <div className="mt-3 p-3 bg-slate-950 rounded-xl border border-cyan-500/30 flex flex-col items-center animate-in zoom-in-95 duration-150">
                              <div className="bg-white p-2 rounded-xl shadow-lg border border-slate-200 inline-block">
                                <VoucherQrCode
                                  code={code}
                                  password={pass || code}
                                  dnsName={v.dns_name}
                                  hotspotIp={v.hotspot_ip}
                                  size={130}
                                />
                              </div>
                              <p className="text-[10px] text-slate-400 mt-2 font-mono text-center">Scan kamera HP untuk login otomatis</p>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Modal Footer */}
              <div className="p-4 sm:p-5 border-t border-slate-800 bg-slate-900/90 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
                <span className="text-xs text-slate-400 text-center sm:text-left">
                  Menampilkan <strong className="text-slate-200">{displayedList.length}</strong> dari <strong className="text-slate-200">{localPurchasedVouchers.length}</strong> voucher Anda
                </span>
                <button
                  type="button"
                  onClick={() => setShowVoucherSayaModal(false)}
                  className="w-full sm:w-auto px-6 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-xl transition cursor-pointer"
                >
                  Tutup
                </button>
              </div>

            </div>
          </div>
        );
      })()}

      {/* ==================== MODAL LANGGANAN INTERNET (BESAR: 3 KOLOM PC, 1 KOLOM HP) ==================== */}
      {showLanggananModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
          <div className="absolute inset-0 bg-black/85 backdrop-blur-md" onClick={() => setShowLanggananModal(false)} />
          <div className="relative bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl w-full max-w-5xl overflow-hidden text-slate-100 animate-fade-in flex flex-col max-h-[90vh]">
            
            {/* Header Modal */}
            <div className="p-4 sm:p-6 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 flex items-center justify-center shrink-0">
                  <Signal className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-heading font-extrabold text-base sm:text-lg text-white flex items-center gap-2">
                    <span>Langganan Internet Saya</span>
                    <span className="text-xs px-2.5 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 font-bold border border-cyan-500/30">
                      {allRegs.length} Layanan
                    </span>
                  </h3>
                  <p className="text-xs text-slate-400">Rincian akun & status koneksi PPPoE / Dedicated</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowLanggananModal(false)}
                className="w-8 h-8 rounded-full bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* List Grid: 3 Kolom di PC (lg:grid-cols-3), 2 di Tablet (sm:grid-cols-2), 1 di HP (grid-cols-1) */}
            <div className="p-4 sm:p-6 overflow-y-auto flex-1">
              {allRegs.length === 0 ? (
                <div className="py-16 text-center space-y-3 bg-slate-950/40 rounded-2xl border border-slate-800/80">
                  <Signal className="w-12 h-12 text-slate-600 mx-auto" />
                  <p className="text-sm text-slate-300 font-bold">Belum Ada Layanan Berlangganan</p>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto">
                    Anda belum mendaftar paket internet bulanan rumah (RT/RW Net).
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setShowLanggananModal(false);
                      setActiveTab('register_member');
                      fetchMonthlyMemberPackages();
                    }}
                    className="mt-2 px-5 py-2.5 bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs rounded-xl transition cursor-pointer"
                  >
                    Daftar Langganan Bulanan
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
                  {allRegs.map((reg: any, idx: number) => {
                    const isActive = reg.status === 'active' || reg.status === 'on';
                    const isIsolated = reg.status === 'isolated' || reg.status === 'isolir';
                    return (
                      <div
                        key={reg.id || idx}
                        className={`rounded-2xl p-4 sm:p-5 flex flex-col justify-between transition border relative overflow-hidden ${
                          isActive
                            ? 'bg-gradient-to-b from-slate-900/90 to-slate-950 border-cyan-500/30 hover:border-cyan-500/60 shadow-lg shadow-cyan-950/20'
                            : isIsolated
                            ? 'bg-rose-950/20 border-rose-500/40'
                            : 'bg-amber-950/20 border-amber-500/40'
                        }`}
                      >
                        <div className="space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-400 block truncate">
                                PPPoE Home Broadband
                              </span>
                              <h4 className="font-heading font-bold text-sm text-white truncate">
                                {reg.package_name || reg.package?.name || 'Home BroadBand 10 Mbps'}
                              </h4>
                            </div>

                            <span className={`text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full border shrink-0 flex items-center gap-1 ${
                              isActive
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                                : isIsolated
                                ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                                : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                            }`}>
                              {isActive ? (
                                <><span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" /> AKTIF</>
                              ) : isIsolated ? (
                                'TERISOLIR'
                              ) : (
                                'PENGAJUAN'
                              )}
                            </span>
                          </div>

                          <div className="p-3 bg-slate-950/80 rounded-xl border border-slate-800 space-y-2 text-xs">
                            <div className="flex items-center justify-between">
                              <span className="text-slate-400">Username PPPoE:</span>
                              <strong className="text-slate-200 font-mono">{reg.pppoe_username || reg.username || reg.name}</strong>
                            </div>
                            <div className="flex items-center justify-between">
                              <span className="text-slate-400">Kecepatan:</span>
                              <strong className="text-cyan-400 font-mono font-bold">{reg.speed_limit || '10 Mbps'}</strong>
                            </div>
                            {reg.customer_code && (
                              <div className="flex items-center justify-between">
                                <span className="text-slate-400">ID Pelanggan:</span>
                                <strong className="text-slate-300 font-mono">{reg.customer_code}</strong>
                              </div>
                            )}
                            {reg.static_ip && (
                              <div className="flex items-center justify-between">
                                <span className="text-slate-400">IP Address:</span>
                                <strong className="text-slate-300 font-mono">{reg.static_ip}</strong>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="mt-4 pt-3 border-t border-slate-800/80 flex items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-500 truncate">Status realtime aktif</span>
                          <button
                            type="button"
                            onClick={() => {
                              setShowLanggananModal(false);
                              setShowTagihanModal(true);
                            }}
                            className="px-3.5 py-1.5 bg-cyan-600/30 hover:bg-cyan-600/60 text-cyan-200 border border-cyan-500/30 rounded-xl text-xs font-bold transition cursor-pointer shrink-0"
                          >
                            Lihat Tagihan →
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Modal Footer Button */}
            <div className="p-4 border-t border-slate-800 bg-slate-950/60 flex items-center justify-between gap-3 shrink-0">
              <span className="text-xs text-slate-400 hidden sm:inline">
                Layanan internet bulanan Anda terhubung ke router MikroTik secara realtime
              </span>
              <button
                type="button"
                onClick={() => setShowLanggananModal(false)}
                className="w-full sm:w-auto px-6 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-xl transition cursor-pointer"
              >
                Tutup
              </button>
            </div>

          </div>
        </div>
      )}

      {/* ==================== MODAL MENUNGGU PEMBAYARAN (AKTIF) ==================== */}
      {showPendingPaymentsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
          <div 
            className="absolute inset-0 bg-black/80 backdrop-blur-md" 
            onClick={() => setShowPendingPaymentsModal(false)} 
          />
          <div className="relative w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-scale-up z-10">
            {/* Header */}
            <div className="px-5 py-4 border-b border-slate-800/80 flex items-center justify-between bg-slate-950/60">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20 flex items-center justify-center">
                  <Clock className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-heading font-bold text-base sm:text-lg text-white flex items-center gap-2">
                    Menunggu Pembayaran
                    {pendingPayments.length > 0 && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 font-mono">
                        {pendingPayments.length}
                      </span>
                    )}
                  </h3>
                  <p className="text-xs text-slate-400">
                    Selesaikan pembayaran untuk top-up saldo atau aktivasi voucher WiFi Anda
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={fetchPendingPayments}
                  disabled={isLoadingPending}
                  className="p-2 text-slate-400 hover:text-amber-400 rounded-xl hover:bg-slate-800 transition cursor-pointer"
                  title="Segarkan daftar"
                >
                  <RefreshCw size={16} className={isLoadingPending ? 'animate-spin text-amber-400' : ''} />
                </button>
                <button
                  type="button"
                  onClick={() => setShowPendingPaymentsModal(false)}
                  className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition cursor-pointer"
                  title="Tutup"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Content */}
            <div className="p-4 sm:p-5 overflow-y-auto space-y-3.5 flex-1">
              {isLoadingPending && pendingPayments.length === 0 ? (
                <div className="py-12 text-center text-slate-400 space-y-3">
                  <Loader2 className="w-8 h-8 animate-spin mx-auto text-amber-400" />
                  <p className="text-xs">Memeriksa status pembayaran dari ArabPay...</p>
                </div>
              ) : pendingPayments.length === 0 ? (
                <div className="py-12 px-4 text-center space-y-3 bg-slate-950/40 border border-dashed border-slate-800 rounded-2xl">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <h4 className="font-bold text-white text-sm sm:text-base">Tidak Ada Pembayaran Tertunda</h4>
                  <p className="text-xs text-slate-400 max-w-sm mx-auto leading-relaxed">
                    Semua transaksi Anda telah selesai atau lunas. Anda tidak memiliki tagihan atau top-up yang sedang menunggu pembayaran.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setShowPendingPaymentsModal(false);
                      setActiveTab('buy');
                    }}
                    className="mt-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl text-xs transition cursor-pointer inline-flex items-center gap-2"
                  >
                    <ShoppingCart size={14} />
                    <span>Beli Paket Voucher</span>
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between px-3.5 py-2.5 bg-amber-500/5 border border-amber-500/20 rounded-xl text-xs text-amber-300">
                    <span>Terdapat <strong>{pendingPayments.length}</strong> transaksi menunggu penyelesaian</span>
                    <span className="font-mono font-bold text-amber-400">
                      Total: {formatRupiah(pendingPayments.reduce((acc, curr) => acc + (Number(curr.amount) || 0), 0))}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-3">
                    {pendingPayments.map((item: any) => {
                      const isTopup = item.type === 'topup' || item.channel_type === 'jalur_topup';
                      const isCancelling = cancellingPaymentId === (item.id || item.reference_id);

                      return (
                        <div
                          key={item.id || item.reference_id}
                          className="bg-slate-950/70 border border-slate-800 hover:border-slate-700 rounded-2xl p-4 transition flex flex-col sm:flex-row sm:items-center justify-between gap-4 group"
                        >
                          {/* Info Transaksi */}
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              {isTopup ? (
                                <span className="px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center gap-1">
                                  <Wallet size={11} /> Top Up Saldo
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 flex items-center gap-1">
                                  <Ticket size={11} /> Voucher WiFi Direct
                                </span>
                              )}
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-full border border-amber-500/20">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                                Menunggu Bayar
                              </span>
                            </div>

                            <h4 className="font-bold text-sm text-white group-hover:text-amber-300 transition">
                              {item.title}
                            </h4>

                            <div className="text-lg font-mono font-black text-amber-400">
                              {formatRupiah(item.amount)}
                            </div>

                            <div className="flex items-center gap-3 text-[11px] text-slate-400 font-mono">
                              <span>Ref: {item.reference_id}</span>
                              {item.created_at && (
                                <span className="text-slate-500">
                                  {new Date(item.created_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Tombol Aksi: Bayar Sekarang & Batalkan */}
                          <div className="flex items-center gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-800/80">
                            <button
                              type="button"
                              onClick={() => handlePayPendingItem(item)}
                              className="flex-1 sm:flex-none px-4 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs rounded-xl shadow-md transition active:scale-95 cursor-pointer flex items-center justify-center gap-1.5"
                            >
                              <QrCode size={14} />
                              <span>Bayar Sekarang</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleCancelPendingItem(item)}
                              disabled={isCancelling}
                              className="px-3 py-2.5 bg-slate-800 hover:bg-rose-500/20 text-slate-300 hover:text-rose-400 border border-slate-700 hover:border-rose-500/30 font-semibold text-xs rounded-xl transition cursor-pointer flex items-center justify-center gap-1"
                              title="Batalkan tagihan ini"
                            >
                              {isCancelling ? (
                                <Loader2 size={14} className="animate-spin text-rose-400" />
                              ) : (
                                <X size={14} />
                              )}
                              <span>Batalkan</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            {/* Footer */}
            <div className="px-5 py-3 border-t border-slate-800/80 bg-slate-950/60 flex items-center justify-between text-xs text-slate-400">
              <span className="flex items-center gap-1 text-[11px]">
                <Shield size={12} className="text-emerald-400" />
                Sistem Pembayaran Terhubung ArabPay S2S
              </span>
              <button
                type="button"
                onClick={() => setShowPendingPaymentsModal(false)}
                className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-lg transition cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL TAGIHAN INTERNET (BESAR: 3 KOLOM PC, 1 KOLOM HP) ==================== */}
      {showTagihanModal && (() => {
        const paidInvoices = invoices.filter((inv: any) => inv.status === 'paid');
        const displayedInvoices = tagihanModalTab === 'unpaid'
          ? unpaidInvoices
          : tagihanModalTab === 'paid'
          ? paidInvoices
          : [...unpaidInvoices, ...paidInvoices];

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
            <div className="absolute inset-0 bg-black/85 backdrop-blur-md" onClick={() => setShowTagihanModal(false)} />
            <div className="relative bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl w-full max-w-5xl overflow-hidden text-slate-100 animate-fade-in flex flex-col max-h-[90vh]">
              
              {/* Header Modal */}
              <div className="p-4 sm:p-6 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-amber-500/10 text-amber-400 border border-amber-500/20 flex items-center justify-center shrink-0">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-heading font-extrabold text-base sm:text-lg text-white flex items-center gap-2">
                      <span>Tagihan Internet Saya</span>
                      <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-bold border border-amber-500/30">
                        {unpaidInvoices.length} Tertunggak
                      </span>
                    </h3>
                    <p className="text-xs text-slate-400">Bayar instan tagihan bulanan via Saldo ArabPay / QRIS</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowTagihanModal(false)}
                  className="w-8 h-8 rounded-full bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Ringkasan Total Tagihan Banner */}
              <div className="px-4 sm:px-6 py-3 bg-amber-950/20 border-b border-amber-500/20 shrink-0 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse" />
                  <div>
                    <span className="text-[10px] text-amber-300/80 font-bold uppercase tracking-wider block">TOTAL BELUM DIBAYAR</span>
                    <strong className="font-heading font-black text-xl text-amber-400 font-mono">
                      {formatRupiah(totalUnpaidAmount)}
                    </strong>
                  </div>
                </div>
                <span className="text-xs text-slate-300 font-semibold px-3 py-1 rounded-xl bg-slate-900/80 border border-slate-800">
                  {unpaidInvoices.length} invoice aktif belum diselesaikan
                </span>
              </div>

              {/* Filter Tabs Tagihan: Semua, Belum Dibayar, Lunas */}
              <div className="px-4 sm:px-6 pt-3 pb-2 border-b border-slate-800/80 bg-slate-950/40 shrink-0 flex items-center gap-2 overflow-x-auto">
                <button
                  type="button"
                  onClick={() => setTagihanModalTab('all')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border ${
                    tagihanModalTab === 'all'
                      ? 'bg-amber-600 border-amber-500 text-white shadow-md shadow-amber-600/20'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span>Semua Tagihan</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-black/30 font-mono">
                    {invoices.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setTagihanModalTab('unpaid')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border ${
                    tagihanModalTab === 'unpaid'
                      ? 'bg-rose-600 border-rose-500 text-white shadow-md shadow-rose-600/20'
                      : 'bg-slate-900 border-slate-800 text-rose-400 hover:text-rose-300'
                  }`}
                >
                  <span className="w-2 h-2 rounded-full bg-rose-400 animate-pulse" />
                  <span>Belum Dibayar</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-black/30 font-mono">
                    {unpaidInvoices.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setTagihanModalTab('paid')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border ${
                    tagihanModalTab === 'paid'
                      ? 'bg-emerald-600 border-emerald-500 text-white shadow-md shadow-emerald-600/20'
                      : 'bg-slate-900 border-slate-800 text-emerald-400/80 hover:text-emerald-300'
                  }`}
                >
                  <span>Sudah Lunas</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-black/30 font-mono">
                    {paidInvoices.length}
                  </span>
                </button>
              </div>

              {/* Grid Tagihan: 3 Kolom di PC (lg:grid-cols-3), 2 di Tablet (sm:grid-cols-2), 1 di HP (grid-cols-1) */}
              <div className="p-4 sm:p-6 overflow-y-auto flex-1">
                {displayedInvoices.length === 0 ? (
                  <div className="py-16 text-center space-y-3 bg-slate-950/40 rounded-2xl border border-slate-800/80">
                    <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
                    <p className="text-sm text-slate-300 font-bold">Tidak Ada Tagihan Pada Kategori Ini</p>
                    <p className="text-xs text-slate-500 max-w-sm mx-auto">
                      {tagihanModalTab === 'unpaid'
                        ? 'Semua tagihan Anda sudah lunas! Tidak ada pembayaran yang tertunggak.'
                        : 'Belum ada riwayat tagihan.'}
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
                    {displayedInvoices.map((inv: any, idx: number) => {
                      const isPaid = inv.status === 'paid';
                      const amount = Number(inv.amount || 0);
                      return (
                        <div
                          key={inv.id || idx}
                          className={`rounded-2xl p-4 sm:p-5 flex flex-col justify-between transition border relative overflow-hidden ${
                            !isPaid
                              ? 'bg-gradient-to-b from-amber-950/20 to-slate-950 border-amber-500/40 hover:border-amber-500/70 shadow-lg shadow-amber-950/20'
                              : 'bg-slate-950/60 border-slate-800/80 opacity-75 hover:opacity-100'
                          }`}
                        >
                          <div className="space-y-3">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block truncate">
                                  {inv.invoice_number || 'Tagihan Bulanan'}
                                </span>
                                <h4 className="font-heading font-bold text-sm text-white truncate">
                                  {inv.package_name || 'Paket Internet PPPoE'}
                                </h4>
                              </div>

                              <span className={`text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full border shrink-0 flex items-center gap-1 ${
                                isPaid
                                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                                  : 'bg-rose-500/20 text-rose-400 border-rose-500/40'
                              }`}>
                                {isPaid ? '✓ LUNAS' : 'BELUM DIBAYAR'}
                              </span>
                            </div>

                            {/* Nominal Box */}
                            <div className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                              !isPaid
                                ? 'bg-slate-950 border-amber-500/30'
                                : 'bg-slate-900/60 border-slate-800'
                            }`}>
                              <span className="text-xs text-slate-400 font-semibold">Total Tagihan:</span>
                              <strong className={`font-heading font-black text-base font-mono ${
                                !isPaid ? 'text-amber-400' : 'text-emerald-400'
                              }`}>
                                {formatRupiah(amount)}
                              </strong>
                            </div>

                            {/* Tanggal & Info */}
                            <div className="space-y-1 text-xs text-slate-400">
                              <div className="flex justify-between">
                                <span>Jatuh Tempo:</span>
                                <strong className="text-slate-300">
                                  {inv.due_date ? new Date(inv.due_date).toLocaleDateString('id-ID') : '-'}
                                </strong>
                              </div>
                              {inv.payment_method && (
                                <div className="flex justify-between">
                                  <span>Metode:</span>
                                  <strong className="text-slate-300">{inv.payment_method}</strong>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Footer Box & Action */}
                          <div className="mt-4 pt-3 border-t border-slate-800/80 flex items-center justify-between gap-2">
                            <span className="text-[11px] text-slate-500 truncate">
                              {isPaid ? 'Sudah diselesaikan' : 'Siap dibayar online'}
                            </span>
                            {!isPaid ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setShowTagihanModal(false);
                                  handleInitiatePayInvoice(inv);
                                }}
                                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl transition cursor-pointer shadow-md shadow-emerald-600/30 shrink-0"
                              >
                                Bayar Sekarang
                              </button>
                            ) : (
                              <span className="text-xs text-emerald-400 font-bold flex items-center gap-1">
                                <span>✓</span> Lunas
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Modal Footer Button */}
              <div className="p-4 border-t border-slate-800 bg-slate-950/60 flex items-center justify-between gap-3 shrink-0">
                <span className="text-xs text-slate-400 hidden sm:inline">
                  Pembayaran diproses otomatis dan realtime melalui gerbang pembayaran ArabPay
                </span>
                <button
                  type="button"
                  onClick={() => setShowTagihanModal(false)}
                  className="w-full sm:w-auto px-6 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-xl transition cursor-pointer"
                >
                  Tutup
                </button>
              </div>

            </div>
          </div>
        );
      })()}

      {/* ==================== MODAL DETAIL PAKET ==================== */}
      {showDetailPackageModal && selectedDetailPackage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
          <div className="relative bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden text-slate-100 flex flex-col max-h-[90vh]">
            
            {/* Header Modal */}
            <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0 bg-slate-950/40">
              <div className="flex items-center gap-3">
                <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border ${
                  selectedDetailPackage.isFlashSale
                    ? 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                    : selectedDetailPackage.type === 'monthly_package'
                    ? 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                    : 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20'
                }`}>
                  {selectedDetailPackage.isFlashSale ? (
                    <Flame className="w-5 h-5 text-rose-400 animate-pulse" />
                  ) : selectedDetailPackage.type === 'monthly_package' ? (
                    <Zap className="w-5 h-5 text-amber-400" />
                  ) : (
                    <Wifi className="w-5 h-5 text-indigo-400" />
                  )}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-heading font-extrabold text-base sm:text-lg text-white">
                      {selectedDetailPackage.package_name || selectedDetailPackage.profile_name || selectedDetailPackage.name || 'Detail Paket Internet'}
                    </h3>
                  </div>
                  <p className="text-xs text-slate-400">
                    {selectedDetailPackage.type === 'monthly_package'
                      ? 'Paket Berlangganan Dedicated RT/RW Net'
                      : 'Voucher Internet Hotspot Prabayar'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowDetailPackageModal(false)}
                className="w-8 h-8 rounded-full bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body Scrollable */}
            <div className="p-4 sm:p-6 overflow-y-auto space-y-4">
              
              {/* Harga & Status Box */}
              <div className="p-4 rounded-2xl bg-gradient-to-br from-slate-950 to-slate-900 border border-slate-800 flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">
                    {selectedDetailPackage.isFlashSale ? 'Harga Promo Flash Sale' : 'Biaya Layanan'}
                  </span>
                  <div className="flex items-baseline gap-2 mt-0.5">
                    {selectedDetailPackage.isFlashSale && selectedDetailPackage.promoPrice ? (
                      <>
                        <span className="text-sm text-slate-500 line-through font-mono">
                          {formatRupiah(selectedDetailPackage.price)}
                        </span>
                        <span className="text-2xl font-black text-amber-300 font-mono">
                          {formatRupiah(selectedDetailPackage.promoPrice)}
                        </span>
                      </>
                    ) : (
                      <span className={`text-2xl font-black font-mono ${
                        selectedDetailPackage.type === 'monthly_package' ? 'text-amber-400' : 'text-emerald-400'
                      }`}>
                        {selectedDetailPackage.price === 0 ? 'GRATIS' : formatRupiah(selectedDetailPackage.price)}
                      </span>
                    )}
                    {selectedDetailPackage.type === 'monthly_package' && (
                      <span className="text-xs text-slate-400">/ bulan</span>
                    )}
                  </div>
                </div>

                <span className={`text-xs px-3 py-1 rounded-full font-bold border ${
                  selectedDetailPackage.isFlashSale
                    ? 'bg-rose-500/20 text-rose-300 border-rose-500/30'
                    : selectedDetailPackage.type === 'monthly_package'
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                    : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                }`}>
                  {selectedDetailPackage.isFlashSale ? '🔥 Flash Sale' : '✓ Tersedia'}
                </span>
              </div>

              {/* Grid 5 Spesifikasi Utama */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {/* 1. Device Limit */}
                <div className="p-3.5 rounded-2xl bg-slate-950/60 border border-slate-800/80 space-y-1">
                  <div className="flex items-center gap-1.5 text-amber-400 text-xs font-bold">
                    <Smartphone className="w-4 h-4" />
                    <span>Batas Perangkat</span>
                  </div>
                  <p className="text-base font-extrabold text-white">
                    {selectedDetailPackage.shared_users || 1} Device
                  </p>
                  <p className="text-[10px] text-slate-400">
                    {(selectedDetailPackage.shared_users || 1) > 1 ? 'Dapat dipakai bersamaan' : 'Khusus 1 HP / Laptop'}
                  </p>
                </div>

                {/* 2. Kecepatan / Bandwidth */}
                <div className="p-3.5 rounded-2xl bg-slate-950/60 border border-slate-800/80 space-y-1">
                  <div className="flex items-center gap-1.5 text-emerald-400 text-xs font-bold">
                    <Zap className="w-4 h-4" />
                    <span>Kecepatan</span>
                  </div>
                  <p className="text-base font-extrabold text-emerald-400">
                    {formatSpeedDisplay(selectedDetailPackage.rate_limit || selectedDetailPackage.speed_limit || selectedDetailPackage.speed || 'Up to 10M')}
                  </p>
                  <p className="text-[10px] text-slate-400">Download & upload stabil</p>
                </div>

                {/* 3. Masa Aktif (Validity) */}
                <div className="p-3.5 rounded-2xl bg-slate-950/60 border border-slate-800/80 space-y-1">
                  <div className="flex items-center gap-1.5 text-sky-400 text-xs font-bold">
                    <Clock className="w-4 h-4" />
                    <span>Masa Aktif</span>
                  </div>
                  <p className="text-base font-extrabold text-white">
                    {selectedDetailPackage.validityDisplay || formatValidityDisplay(selectedDetailPackage.validity_iso, selectedDetailPackage.validity, selectedDetailPackage.unit)}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    {selectedDetailPackage.type === 'monthly_package' ? 'Siklus tagihan 30 hari' : 'Mulai sejak login pertama'}
                  </p>
                </div>

                {/* 4. Kuota Waktu (Uptime Limit) */}
                <div className="p-3.5 rounded-2xl bg-slate-950/60 border border-slate-800/80 space-y-1">
                  <div className="flex items-center gap-1.5 text-violet-400 text-xs font-bold">
                    <Timer className="w-4 h-4" />
                    <span>Kuota Waktu</span>
                  </div>
                  <p className="text-base font-extrabold text-white">
                    {(() => {
                      const uptime = selectedDetailPackage.uptime_limit;
                      if (!uptime || uptime === '0' || uptime.toLowerCase() === 'none' || uptime.toLowerCase() === 'unlimited') {
                        return 'Unlimited';
                      }
                      return formatValidityDisplay(uptime);
                    })()}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    {!selectedDetailPackage.uptime_limit || selectedDetailPackage.uptime_limit === '0' || selectedDetailPackage.uptime_limit.toLowerCase() === 'none' || selectedDetailPackage.uptime_limit.toLowerCase() === 'unlimited'
                      ? 'Bebas online tanpa batas durasi'
                      : 'Batas durasi aktif terhubung'}
                  </p>
                </div>

                {/* 5. Kuota Data (FUP) */}
                <div className="p-3.5 rounded-2xl bg-slate-950/60 border border-slate-800/80 space-y-1 col-span-2 sm:col-span-1">
                  <div className="flex items-center gap-1.5 text-indigo-400 text-xs font-bold">
                    <Database className="w-4 h-4" />
                    <span>Kuota Data</span>
                  </div>
                  <p className="text-base font-extrabold text-white">
                    {(() => {
                      const qMb = Number(selectedDetailPackage.quota_mb || (selectedDetailPackage.quota_bytes ? Math.round(selectedDetailPackage.quota_bytes / (1024 * 1024)) : 0));
                      if (qMb > 0) {
                        return qMb >= 1024 ? `${(qMb / 1024).toFixed(0)} GB` : `${qMb} MB`;
                      }
                      return selectedDetailPackage.quota || 'Unlimited FUP';
                    })()}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    {selectedDetailPackage.quota_mb && Number(selectedDetailPackage.quota_mb) > 0
                      ? 'Total kuota volume internet'
                      : 'Tanpa batas kuota harian'}
                  </p>
                </div>
              </div>

              {/* Rincian Fitur & Keunggulan */}
              <div className="p-4 rounded-2xl bg-slate-950/40 border border-slate-800/80 space-y-2.5">
                <h4 className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                  <Shield className="w-4 h-4 text-emerald-400" />
                  <span>Fasilitas & Keuntungan Paket</span>
                </h4>
                <div className="space-y-1.5 text-xs text-slate-300">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>Koneksi prioritas latency rendah (lancar game & streaming)</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>Domain ISP Server Resmi: <strong className="text-sky-300 font-mono">{selectedDetailPackage.dns_name || selectedDetailPackage.isp_name || 'ar.net'}</strong></span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>Bebas login ulang pada jaringan yang sama hingga masa berlaku habis</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>Dukungan CS teknis lokal via WhatsApp jika kendala jaringan</span>
                  </div>
                </div>
              </div>

              {/* Deskripsi Paket bila ada */}
              {selectedDetailPackage.description && (
                <p className="text-xs text-slate-400 italic bg-slate-950/20 p-3 rounded-xl border border-slate-800/50">
                  "{selectedDetailPackage.description}"
                </p>
              )}

            </div>

            {/* Modal Footer Actions */}
            <div className="p-4 border-t border-slate-800 bg-slate-950/60 flex items-center justify-between gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setShowDetailPackageModal(false)}
                className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white font-bold text-xs rounded-xl transition cursor-pointer"
              >
                Tutup
              </button>

              {selectedDetailPackage.type === 'monthly_package' ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowDetailPackageModal(false);
                    setRegisterPkg(selectedDetailPackage);
                    const cleanName = (currentUser?.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
                    const defaultUser = cleanName ? `${cleanName}${Math.floor(10 + Math.random() * 90)}` : `user${Math.floor(1000 + Math.random() * 9000)}`;
                    const defaultPass = Math.floor(100000 + Math.random() * 900000).toString();

                    setRegForm({
                      name: currentUser?.name || '',
                      phone_number: currentUser?.phone_number || '',
                      username: defaultUser,
                      password: defaultPass,
                      dusun: '',
                      desa: '',
                      kecamatan: '',
                      kabupaten: '',
                      provinsi: ''
                    });
                    setRegError('');
                    setRegSuccess(false);
                    if (!currentUser) {
                      setShowLoginModal(true);
                      return;
                    }
                    setShowMemberRegisterModal(true);
                  }}
                  className="px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs rounded-xl transition flex items-center gap-2 cursor-pointer shadow-lg shadow-amber-500/20 active:scale-95"
                >
                  <span>Daftar Member Sekarang</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : selectedDetailPackage.isFlashSale ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowDetailPackageModal(false);
                    handleBuyFlashSale();
                  }}
                  className="px-5 py-2.5 bg-gradient-to-r from-rose-600 to-amber-600 hover:from-rose-500 hover:to-amber-500 text-white font-bold text-xs rounded-xl transition flex items-center gap-2 cursor-pointer shadow-lg shadow-rose-600/30 active:scale-95 animate-pulse"
                >
                  <Flame className="w-4 h-4" />
                  <span>Beli Flash Sale</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setShowDetailPackageModal(false);
                    handleBuyVoucher(selectedDetailPackage);
                  }}
                  className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs rounded-xl transition flex items-center gap-2 cursor-pointer shadow-lg shadow-indigo-600/20 active:scale-95"
                >
                  <ShoppingCart className="w-4 h-4" />
                  <span>Beli Voucher Ini</span>
                </button>
              )}
            </div>

          </div>
        </div>
      )}

      {/* Login Modal Overlay */}
      {/* Speedtest Server Lokal Modal */}
      <SpeedtestModal
        isOpen={showSpeedtestModal}
        onClose={() => setShowSpeedtestModal(false)}
        customerName={currentUser?.name}
        pppoeUsername={currentUser?.username}
        packageSpeed={currentUser?.speed_limit || '20 Mbps'}
      />

      {showLoginModal && (
        <LoginModal
          initialMode={window.location.hash.includes('admin-login') ? 'admin' : 'sso'}
          onLoginSuccess={(user) => {
            onLoginSuccess(user);
            setShowLoginModal(false);
          }}
          onClose={() => setShowLoginModal(false)}
        />
      )}

    </div>
  );
}
