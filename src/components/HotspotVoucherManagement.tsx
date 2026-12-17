import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Ticket, 
  Zap, 
  Search, 
  Printer, 
  CheckCircle2, 
  AlertCircle, 
  RefreshCw, 
  Server, 
  Trash2, 
  Layers, 
  Plus, 
  FileText,
  Calendar,
  DollarSign,
  X,
  Smartphone,
  Eye,
  EyeOff,
  ShieldCheck,
  Globe,
  CreditCard,
  Clock,
  QrCode,
  Palette,
  Sliders,
  Sparkles
} from 'lucide-react';
import HeaderBar from './HeaderBar';
import { BusinessProfile } from '../types';
import { getApiUrl } from '../config/api';
import { getVouchersFromFirestore } from '../services/firebaseService';
import VoucherQrCode from './VoucherQrCode';
import QRCode from 'qrcode';
import VoucherTemplateEditorModal, { VOUCHER_TEMPLATE_PRESETS } from './VoucherTemplateEditorModal';

interface RouterItem {
  id: string;
  name: string;
  ip_address: string;
}

interface RouterProfileItem {
  id: string;
  router_id: string;
  name: string;
  type: string;
  rate_limit?: string;
  package_name?: string;
  package_price?: number;
}

interface VoucherItem {
  id: string;
  batch_id: string;
  router_id: string;
  router_profile_id: string;
  code: string;
  password: string;
  status: string;
  comment?: string;
  created_at: string;
  router_name?: string;
  router_ip?: string;
  profile_name?: string;
  rate_limit?: string;
  package_name?: string;
  package_price?: number;
  validity_days?: number;
  validity_unit?: string;
  validity_value?: number;
  validity_iso?: string;
  grace_period_iso?: string;
  uptime_limit?: string;
  quota_mb?: number;
  first_login_at?: string;
  mac_address?: string;
  ip_address?: string;
  expired_at?: string;
  sold_to?: string;
  sold_at?: string;
  invoice_id?: string;
  invoice_number?: string;
  is_synced?: boolean;
  last_synced_at?: string;
  sync_error?: string;
}

interface MissingVoucherItem {
  id: string;
  code: string;
  router_id: string;
  router_name: string;
  profile_name: string;
  package_price: number;
  status: string;
  error?: string;
}

interface InspectionResult {
  total_active_db: number;
  found_in_mikrotik: number;
  missing_in_mikrotik: number;
  missing_vouchers: MissingVoucherItem[];
  routers_status: Array<{
    router_id: string;
    router_name: string;
    ip_address: string;
    status: 'online' | 'offline';
    error?: string;
    total_active: number;
    found: number;
    missing: number;
    total_users_in_mikrotik?: number;
  }>;
}

interface HotspotVoucherManagementProps {
  profile: BusinessProfile;
  t: any;
  onLogout: () => void;
}

export default function HotspotVoucherManagement({ profile, t, onLogout }: HotspotVoucherManagementProps) {
  const [vouchers, setVouchers] = useState<VoucherItem[]>([]);
  const [routers, setRouters] = useState<RouterItem[]>([]);
  const [routerProfiles, setRouterProfiles] = useState<RouterProfileItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Tabs & Modals State
  const [activeTab, setActiveTab] = useState<'vouchers' | 'batches'>('vouchers');
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [showSyncModal, setShowSyncModal] = useState(false);
  const [syncTargetRouterId, setSyncTargetRouterId] = useState<string>('');
  const [inspecting, setInspecting] = useState(false);
  const [inspectionResult, setInspectionResult] = useState<InspectionResult | null>(null);
  const [showMissingList, setShowMissingList] = useState(false);

  // Walled Garden State
  const [showWalledGardenModal, setShowWalledGardenModal] = useState(false);
  const [wgRouterId, setWgRouterId] = useState<string>('');
  const [wgLoading, setWgLoading] = useState(false);
  const [wgStatus, setWgStatus] = useState<{ 
    is_configured: boolean; 
    entries: any[]; 
    default_hosts: string[];
    env_billing_host?: string;
    env_wallet_url?: string;
  } | null>(null);
  const [wgActionLoading, setWgActionLoading] = useState(false);
  const [customHost, setCustomHost] = useState('');
  const [activeSingleHost, setActiveSingleHost] = useState<string | null>(null);

  // Deploy Portal Hotspot State
  const [showDeployPortalModal, setShowDeployPortalModal] = useState(false);
  const [deployRouterId, setDeployRouterId] = useState<string>('');
  const [deployTargetDir, setDeployTargetDir] = useState<string>('');
  const [deployActivateProfile, setDeployActivateProfile] = useState<boolean>(true);
  const [deployLoading, setDeployLoading] = useState<boolean>(false);
  const [deployResult, setDeployResult] = useState<any>(null);

  // Search & Filter State
  const [searchTerm, setSearchTerm] = useState('');
  const [filterRouter, setFilterRouter] = useState<string>('all');
  const [filterSource, setFilterSource] = useState<'all' | 'admin' | 'customer'>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | 'used' | 'sold' | 'available'>('all');
  const [filterSync, setFilterSync] = useState<'all' | 'synced' | 'unsynced'>('all');
  const [syncing, setSyncing] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [submitLoading, setSubmitLoading] = useState(false);
  const [printBatchId, setPrintBatchId] = useState<string>('all');
  const [printDnsOrIp, setPrintDnsOrIp] = useState<string>('ar.net');
  const [showQrOnPrint, setShowQrOnPrint] = useState<boolean>(true);

  // Template Customization Engine State
  const [showTemplateEditorModal, setShowTemplateEditorModal] = useState<boolean>(false);
  const [activeTemplateId, setActiveTemplateId] = useState<string>(() => {
    return localStorage.getItem('arbill_voucher_active_template_id') || 'mikhmon-default';
  });
  const [activeTemplateHtml, setActiveTemplateHtml] = useState<string>(() => {
    return localStorage.getItem('arbill_voucher_custom_html') || 
           VOUCHER_TEMPLATE_PRESETS.find(p => p.id === 'mikhmon-default')?.html || 
           VOUCHER_TEMPLATE_PRESETS[0].html;
  });
  const [activeTemplateCss, setActiveTemplateCss] = useState<string>(() => {
    return localStorage.getItem('arbill_voucher_custom_css') || 
           VOUCHER_TEMPLATE_PRESETS.find(p => p.id === 'mikhmon-default')?.css || 
           VOUCHER_TEMPLATE_PRESETS[0].css;
  });
  const [generatedQrMap, setGeneratedQrMap] = useState<{ [key: string]: string }>({});
  const qrCacheRef = useRef<Map<string, string>>(new Map());
  const [isGeneratingQr, setIsGeneratingQr] = useState<boolean>(false);
  const [qrProgress, setQrProgress] = useState<{ current: number; total: number }>({ current: 0, total: 0 });
  const [printLimit, setPrintLimit] = useState<number>(60);

  // Sync print-mode-voucher class on body for clean paper printing
  useEffect(() => {
    if (showPrintModal) {
      document.body.classList.add('print-mode-voucher');
    } else {
      document.body.classList.remove('print-mode-voucher');
    }
    return () => {
      document.body.classList.remove('print-mode-voucher');
    };
  }, [showPrintModal]);

  // Switch template preset
  const handleSelectPrintPreset = (presetId: string) => {
    setActiveTemplateId(presetId);
    localStorage.setItem('arbill_voucher_active_template_id', presetId);
    if (presetId === 'custom') return;
    const preset = VOUCHER_TEMPLATE_PRESETS.find(p => p.id === presetId);
    if (preset) {
      setActiveTemplateHtml(preset.html);
      setActiveTemplateCss(preset.css);
      localStorage.setItem('arbill_voucher_custom_html', preset.html);
      localStorage.setItem('arbill_voucher_custom_css', preset.css);
    }
  };

  const handleApplyTemplate = (tpl: { id: string; html: string; css: string }) => {
    setActiveTemplateId(tpl.id);
    setActiveTemplateHtml(tpl.html);
    setActiveTemplateCss(tpl.css);
  };

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  // Generator Form State
  const [selectedRouterId, setSelectedRouterId] = useState<string>('');
  const [selectedProfileId, setSelectedProfileId] = useState<string>('');
  const [count, setCount] = useState<string>('10');
  const [codeLength, setCodeLength] = useState<string>('6');
  const [codePrefix, setCodePrefix] = useState<string>('');
  const [charType, setCharType] = useState<'lower' | 'upper' | 'numbers' | 'mixed'>('lower');

  const parseJsonResponse = async (res: Response) => {
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      const text = await res.text();
      if (text.includes('<!DOCTYPE') || text.includes('<html')) {
        throw new Error('Server Express (port 3006) belum berjalan. Jalankan `npm run server` di terminal.');
      }
      throw new Error(`Respons server bukan JSON (HTTP ${res.status})`);
    }
    return await res.json();
  };

  const fetchData = async () => {
    setLoading(true);
    try {
      const apiUrl = getApiUrl();
      let fetched = false;

      if (apiUrl) {
        try {
          const [resVc, resRtr, resProf] = await Promise.all([
            fetch(`${apiUrl}/api/vouchers`),
            fetch(`${apiUrl}/api/routers`),
            fetch(`${apiUrl}/api/router-profiles`)
          ]);

          const dataVc = await parseJsonResponse(resVc);
          const dataRtr = await parseJsonResponse(resRtr);
          const dataProf = await parseJsonResponse(resProf);

          if (dataVc.success && Array.isArray(dataVc.vouchers)) {
            setVouchers(dataVc.vouchers);
            fetched = true;
          }

          if (dataRtr.success && Array.isArray(dataRtr.routers)) {
            setRouters(dataRtr.routers);
            if (dataRtr.routers.length > 0 && !selectedRouterId) {
              setSelectedRouterId(dataRtr.routers[0].id);
            }
          }

          if (dataProf.success && Array.isArray(dataProf.profiles)) {
            setRouterProfiles(dataProf.profiles);
          }
        } catch (apiErr) {
          console.warn('Backend API fetch failed, falling back to direct Firebase Firestore:', apiErr);
        }
      }

      if (!fetched) {
        const fbData = await getVouchersFromFirestore();
        if (fbData.success && Array.isArray(fbData.vouchers)) {
          setVouchers(fbData.vouchers as any);
        }
      }
    } catch (err: any) {
      console.error('Failed to fetch vouchers:', err);
      setToastMsg({ type: 'error', text: err?.message || 'Gagal memuat data voucher.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Filter Hotspot Profiles for the selected router (Strictly connected to a package with type 'hotspot_voucher')
  const availableHotspotProfiles = useMemo(() => {
    return routerProfiles.filter(p => {
      const matchRouter = !selectedRouterId || p.router_id === selectedRouterId;
      const matchType = p.type === 'hotspot';
      const hasPackageLinked = Boolean((p as any).package_id || (p as any).package_name);
      const isVoucherPackage = (p as any).package_type === 'hotspot_voucher';
      return matchRouter && matchType && hasPackageLinked && isVoucherPackage;
    });
  }, [routerProfiles, selectedRouterId]);

  // Auto select first profile when router changes
  useEffect(() => {
    if (availableHotspotProfiles.length > 0) {
      setSelectedProfileId(availableHotspotProfiles[0].id);
    } else {
      setSelectedProfileId('');
    }
  }, [selectedRouterId, availableHotspotProfiles]);

  const handleGenerateVouchers = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRouterId || !selectedProfileId || !count) {
      setToastMsg({ type: 'error', text: 'Router, Profile Hotspot, dan Jumlah Voucher wajib diisi!' });
      return;
    }

    setSubmitLoading(true);
    setToastMsg(null);

    try {
      const apiUrl = getApiUrl();
      const res = await fetch(`${apiUrl}/api/vouchers/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          router_id: selectedRouterId,
          router_profile_id: selectedProfileId,
          count: parseInt(count) || 10,
          code_length: parseInt(codeLength) || 6,
          code_prefix: codePrefix.trim(),
          char_type: charType,
          admin_id: (profile as any)?.id || 'admin'
        })
      });

      const data = await parseJsonResponse(res);
      if (data.success) {
        setToastMsg({ type: 'success', text: data.message });
        setPrintBatchId(data.batch_id);
        setShowGenerateModal(false);
        fetchData();
        // Ask to print batch
        if (confirm('Voucher berhasil di-generate! Apakah Anda ingin mencetak batch voucher ini sekarang?')) {
          setShowPrintModal(true);
        }
      } else {
        setToastMsg({ type: 'error', text: data.message || 'Gagal me-generate voucher.' });
      }
    } catch (err: any) {
      setToastMsg({ type: 'error', text: `Gagal me-generate voucher: ${err?.message || 'Error'}` });
    } finally {
      setSubmitLoading(false);
    }
  };

  const handleDeleteBatch = async (batchId: string) => {
    if (!confirm('Apakah Anda yakin ingin menghapus seluruh voucher dalam batch ini?')) return;

    try {
      const apiUrl = getApiUrl();
      const res = await fetch(`${apiUrl}/api/vouchers/batch/${batchId}`, {
        method: 'DELETE'
      });
      const data = await parseJsonResponse(res);
      if (data.success) {
        setToastMsg({ type: 'success', text: data.message });
        fetchData();
      } else {
        setToastMsg({ type: 'error', text: data.message || 'Gagal menghapus batch voucher.' });
      }
    } catch (err) {
      setToastMsg({ type: 'error', text: 'Gagal menghapus batch voucher.' });
    }
  };

  const inspectMikrotikLive = async (targetRouterId?: string) => {
    setInspecting(true);
    try {
      const apiUrl = getApiUrl();
      const rId = targetRouterId !== undefined ? targetRouterId : syncTargetRouterId;
      const res = await fetch(`${apiUrl}/api/vouchers/inspect-mikrotik`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ router_id: rId !== 'all' ? rId : undefined })
      });
      const data = await parseJsonResponse(res);
      if (data.success) {
        setInspectionResult(data);
      } else {
        setToastMsg({ type: 'error', text: data.message || 'Gagal memeriksa status router MikroTik.' });
      }
    } catch (err: any) {
      console.error('Inspection error:', err);
    } finally {
      setInspecting(false);
    }
  };

  useEffect(() => {
    if (showSyncModal && syncTargetRouterId) {
      inspectMikrotikLive(syncTargetRouterId);
      setShowMissingList(false);
    } else {
      setInspectionResult(null);
      setShowMissingList(false);
    }
  }, [showSyncModal, syncTargetRouterId]);

  const handleSyncAllActiveVouchers = async () => {
    setSyncing(true);
    setToastMsg(null);
    try {
      const apiUrl = getApiUrl();
      const res = await fetch(`${apiUrl}/api/vouchers/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          router_id: syncTargetRouterId !== 'all' ? syncTargetRouterId : undefined
        })
      });
      const data = await parseJsonResponse(res);
      if (data.success) {
        setToastMsg({ type: 'success', text: data.message });
        await inspectMikrotikLive(syncTargetRouterId);
        fetchData();
      } else {
        setToastMsg({ type: 'error', text: data.message || 'Gagal menyinkronkan voucher.' });
      }
    } catch (err: any) {
      setToastMsg({ type: 'error', text: `Gagal sinkronisasi: ${err.message}` });
    } finally {
      setSyncing(false);
    }
  };

  const fetchWalledGardenStatus = async (routerId: string) => {
    if (!routerId) return;
    setWgLoading(true);
    try {
      const apiUrl = getApiUrl();
      const res = await fetch(`${apiUrl}/api/routers/${routerId}/walled-garden-status`);
      const data = await parseJsonResponse(res);
      if (data.success) {
        setWgStatus(data);
      }
    } catch (err: any) {
      console.error('Failed to fetch WG status:', err);
    } finally {
      setWgLoading(false);
    }
  };

  const handleSetupWalledGarden = async () => {
    if (!wgRouterId) return;
    setWgActionLoading(true);
    try {
      const apiUrl = getApiUrl();
      const hosts = ['*arbill*', '*arabpay.my.id*', '*arabpay*'];
      if (customHost.trim()) {
        hosts.push(customHost.trim());
      }
      const res = await fetch(`${apiUrl}/api/routers/${wgRouterId}/setup-walled-garden`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hosts })
      });
      const data = await parseJsonResponse(res);
      if (data.success) {
        setToastMsg({ type: 'success', text: data.message });
        setCustomHost('');
        await fetchWalledGardenStatus(wgRouterId);
      } else {
        setToastMsg({ type: 'error', text: data.message || 'Gagal memasang Walled Garden.' });
      }
    } catch (err: any) {
      setToastMsg({ type: 'error', text: `Gagal: ${err.message}` });
    } finally {
      setWgActionLoading(false);
    }
  };

  const handleRemoveWalledGarden = async () => {
    if (!wgRouterId) return;
    if (!confirm('Apakah Anda yakin ingin mencabut seluruh rule bypass Walled Garden di router ini?')) return;
    setWgActionLoading(true);
    try {
      const apiUrl = getApiUrl();
      const res = await fetch(`${apiUrl}/api/routers/${wgRouterId}/remove-walled-garden`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });
      const data = await parseJsonResponse(res);
      if (data.success) {
        setToastMsg({ type: 'success', text: data.message });
        await fetchWalledGardenStatus(wgRouterId);
      } else {
        setToastMsg({ type: 'error', text: data.message || 'Gagal menghapus Walled Garden.' });
      }
    } catch (err: any) {
      setToastMsg({ type: 'error', text: `Gagal: ${err.message}` });
    } finally {
      setWgActionLoading(false);
    }
  };

  const isPoinActive = (pattern: string) => {
    if (!wgStatus?.entries) return false;
    const cleanP = pattern.replace(/\*/g, '').toLowerCase();
    return wgStatus.entries.some(e => {
      const h = (e.dst_host || '').toLowerCase();
      return h === pattern.toLowerCase() || (cleanP && h.includes(cleanP));
    });
  };

  const handleToggleSingleHost = async (pattern: string, currentlyActive: boolean) => {
    if (!wgRouterId) return;
    setActiveSingleHost(pattern);
    try {
      const apiUrl = getApiUrl();
      if (currentlyActive) {
        // Cabut / Unsync
        const res = await fetch(`${apiUrl}/api/routers/${wgRouterId}/remove-walled-garden`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ host: pattern })
        });
        const data = await parseJsonResponse(res);
        if (data.success) {
          setToastMsg({ type: 'success', text: data.message });
          await fetchWalledGardenStatus(wgRouterId);
        } else {
          setToastMsg({ type: 'error', text: data.message || 'Gagal mencabut rule.' });
        }
      } else {
        // Pasang / Sync
        const res = await fetch(`${apiUrl}/api/routers/${wgRouterId}/setup-walled-garden`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ hosts: [pattern] })
        });
        const data = await parseJsonResponse(res);
        if (data.success) {
          setToastMsg({ type: 'success', text: data.message });
          await fetchWalledGardenStatus(wgRouterId);
        } else {
          setToastMsg({ type: 'error', text: data.message || 'Gagal memasang rule.' });
        }
      }
    } catch (err: any) {
      setToastMsg({ type: 'error', text: `Gagal: ${err.message}` });
    } finally {
      setActiveSingleHost(null);
    }
  };

  useEffect(() => {
    if (showWalledGardenModal && wgRouterId) {
      fetchWalledGardenStatus(wgRouterId);
    }
  }, [showWalledGardenModal, wgRouterId]);

  // Active vouchers eligible for sync
  const eligibleSyncVouchers = useMemo(() => {
    return vouchers.filter(v => {
      if (syncTargetRouterId !== 'all' && v.router_id !== syncTargetRouterId) {
        return false;
      }
      const isActiveOrSold = v.status === 'active' || v.status === 'sold';
      const isUsedNotExpired = v.status === 'used' && (!v.expired_at || new Date(v.expired_at).getTime() > Date.now());
      return isActiveOrSold || isUsedNotExpired;
    });
  }, [vouchers, syncTargetRouterId]);

  const syncStats = useMemo(() => {
    const total = eligibleSyncVouchers.length;
    const unsynced = eligibleSyncVouchers.filter(v => !v.is_synced).length;
    const synced = eligibleSyncVouchers.filter(v => v.is_synced).length;
    return { total, unsynced, synced };
  }, [eligibleSyncVouchers]);

  const handleSyncSingleVoucher = async (voucherId: string) => {
    setSyncingId(voucherId);
    try {
      const apiUrl = getApiUrl();
      const res = await fetch(`${apiUrl}/api/vouchers/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ voucher_id: voucherId })
      });
      const data = await parseJsonResponse(res);
      if (data.success) {
        setToastMsg({ type: 'success', text: data.message });
        fetchData();
      } else {
        setToastMsg({ type: 'error', text: data.message || 'Gagal menyinkronkan voucher.' });
      }
    } catch (err: any) {
      setToastMsg({ type: 'error', text: `Gagal sinkronisasi: ${err.message}` });
    } finally {
      setSyncingId(null);
    }
  };

  // Group vouchers by batch_id for Tab 2
  const batchSummaries = useMemo(() => {
    const groups: { [batchId: string]: { batch_id: string; created_at: string; router_name: string; profile_name: string; package_price: number; count: number } } = {};

    vouchers.forEach(v => {
      const bId = v.batch_id || 'unbatched';
      if (!groups[bId]) {
        groups[bId] = {
          batch_id: bId,
          created_at: v.created_at,
          router_name: v.router_name || 'Mikrotik Router',
          profile_name: v.profile_name || 'Hotspot Profile',
          package_price: Number(v.package_price) || 0,
          count: 0
        };
      }
      groups[bId].count += 1;
    });

    return Object.values(groups).sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [vouchers]);

  // Helper parse comment voucher: vc-YYYY-MM-DD 23:59:59-N|<penanda>|<id>|<profil>
  const parseVoucherComment = (comment?: string) => {
    if (!comment) return null;
    const parts = comment.split('|');
    if (parts.length >= 2) {
      const rawDate = parts[0]?.trim();
      const source = parts[1]?.toLowerCase() === 'mandiri' ? 'mandiri' : (parts[1]?.toLowerCase() === 'admin' ? 'admin' : null);
      const creatorId = parts[2]?.trim() || null;
      const profileName = parts[3]?.trim() || null;
      return { rawDate, source, creatorId, profileName };
    }
    return null;
  };

  // Filter Vouchers
  const filteredVouchers = useMemo(() => {
    return vouchers.filter(v => {
      const q = searchTerm.toLowerCase();
      const commentMeta = parseVoucherComment(v.comment);
      const matchesSearch = v.code.toLowerCase().includes(q) ||
                            (v.router_name && v.router_name.toLowerCase().includes(q)) ||
                            (v.profile_name && v.profile_name.toLowerCase().includes(q)) ||
                            (v.sold_to && v.sold_to.toLowerCase().includes(q)) ||
                            (v.invoice_number && v.invoice_number.toLowerCase().includes(q)) ||
                            (v.mac_address && v.mac_address.toLowerCase().includes(q)) ||
                            (v.comment && v.comment.toLowerCase().includes(q)) ||
                            (commentMeta?.creatorId && commentMeta.creatorId.toLowerCase().includes(q));

      const matchesRouter = filterRouter === 'all' || v.router_name === filterRouter;

      const isCustomer = commentMeta?.source === 'mandiri' ||
                         v.comment?.includes('|mandiri|') ||
                         v.batch_id === 'vc-instant-ondemand' ||
                         Boolean(v.sold_to) ||
                         Boolean(v.invoice_id);

      const matchesSource = filterSource === 'all' ||
                            (filterSource === 'customer' && isCustomer) ||
                            (filterSource === 'admin' && !isCustomer);

      const isUsed = Boolean(v.first_login_at) || v.status === 'used';
      const isSold = (v.status === 'sold' || isCustomer) && !isUsed;
      const isAvailable = !isUsed && !isSold;

      const matchesStatus = filterStatus === 'all' ||
                            (filterStatus === 'used' && isUsed) ||
                            (filterStatus === 'sold' && isSold) ||
                            (filterStatus === 'available' && isAvailable);

      const matchesSync = filterSync === 'all' ||
                          (filterSync === 'synced' && Boolean(v.is_synced)) ||
                          (filterSync === 'unsynced' && !v.is_synced);

      return matchesSearch && matchesRouter && matchesSource && matchesStatus && matchesSync;
    });
  }, [vouchers, searchTerm, filterRouter, filterSource, filterStatus, filterSync]);

  // Reset page on filter change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, filterRouter, filterSource, filterStatus, filterSync]);

  const totalItems = filteredVouchers.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / itemsPerPage));
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = Math.min(startIndex + itemsPerPage, totalItems);
  const paginatedVouchers = filteredVouchers.slice(startIndex, endIndex);

  const rawPrintVouchers = useMemo(() => {
    if (printBatchId === 'all') {
      return filteredVouchers;
    }
    return vouchers.filter(v => v.batch_id === printBatchId);
  }, [printBatchId, filteredVouchers, vouchers]);

  const printVouchersList = useMemo(() => {
    if (printLimit > 0 && printLimit < rawPrintVouchers.length) {
      return rawPrintVouchers.slice(0, printLimit);
    }
    return rawPrintVouchers;
  }, [rawPrintVouchers, printLimit]);

  // Pre-generate QR data URLs when print modal opens (chunked & cached to prevent freezing)
  useEffect(() => {
    if (!showPrintModal || printVouchersList.length === 0) {
      setIsGeneratingQr(false);
      return;
    }

    let isMounted = true;
    const cleanHost = (printDnsOrIp.trim() || 'ar.net')
      .replace(/^https?:\/\//i, '')
      .replace(/\/login.*$/i, '');

    // Identify which vouchers still need QR code generation
    const missingVouchers = printVouchersList.filter((v) => {
      const pass = v.password || v.code;
      const cacheKey = `${cleanHost}:${v.code}:${pass}`;
      return !qrCacheRef.current.has(cacheKey);
    });

    // If all are already in cache, load them into state in one go
    if (missingVouchers.length === 0) {
      setIsGeneratingQr(false);
      setGeneratedQrMap((prev) => {
        let changed = false;
        const updated = { ...prev };
        printVouchersList.forEach((v) => {
          const pass = v.password || v.code;
          const cacheKey = `${cleanHost}:${v.code}:${pass}`;
          const cachedUrl = qrCacheRef.current.get(cacheKey);
          if (cachedUrl && updated[v.code] !== cachedUrl) {
            updated[v.code] = cachedUrl;
            changed = true;
          }
        });
        return changed ? updated : prev;
      });
      return;
    }

    setIsGeneratingQr(true);
    setQrProgress({ current: 0, total: missingVouchers.length });

    // Process missing QR codes in small chunks of 25 with event-loop yield so UI never freezes
    const CHUNK_SIZE = 25;
    (async () => {
      for (let i = 0; i < missingVouchers.length; i += CHUNK_SIZE) {
        if (!isMounted) break;
        const chunk = missingVouchers.slice(i, i + CHUNK_SIZE);
        const results = await Promise.all(
          chunk.map(async (v) => {
            const pass = v.password || v.code;
            const qrLoginUrl = `http://${cleanHost}/login?username=${encodeURIComponent(v.code)}&password=${encodeURIComponent(pass)}`;
            const cacheKey = `${cleanHost}:${v.code}:${pass}`;
            try {
              const url = await QRCode.toDataURL(qrLoginUrl, {
                width: 160,
                margin: 1,
                errorCorrectionLevel: 'M',
                color: { dark: '#000000', light: '#ffffff' }
              });
              qrCacheRef.current.set(cacheKey, url);
              return { code: v.code, url };
            } catch (err) {
              return null;
            }
          })
        );

        if (!isMounted) break;

        // Batch update state per chunk
        setGeneratedQrMap((prev) => {
          const updated = { ...prev };
          results.forEach((r) => {
            if (r) updated[r.code] = r.url;
          });
          return updated;
        });

        setQrProgress({
          current: Math.min(i + CHUNK_SIZE, missingVouchers.length),
          total: missingVouchers.length
        });

        // Yield to browser to keep scrolling and clicks 100% smooth
        await new Promise((resolve) => setTimeout(resolve, 20));
      }

      if (isMounted) {
        setIsGeneratingQr(false);
      }
    })();

    return () => {
      isMounted = false;
    };
  }, [showPrintModal, printVouchersList, printDnsOrIp]);

  // Fast offline SVG placeholder to prevent lagging network requests
  const QR_PLACEHOLDER_SVG = `data:image/svg+xml;utf8,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160"><rect width="160" height="160" fill="#f8fafc" rx="8"/><rect x="25" y="25" width="110" height="110" fill="none" stroke="#cbd5e1" stroke-width="2" stroke-dasharray="4"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-family="sans-serif" font-size="10" font-weight="bold" fill="#94a3b8">QR Loading...</text></svg>'
  )}`;

  // Compile individual voucher HTML from active template
  const compilePrintVoucherHtml = (v: any, index: number): string => {
    const cleanHost = (printDnsOrIp.trim() || 'ar.net')
      .replace(/^https?:\/\//i, '')
      .replace(/\/login.*$/i, '');
    const pass = v.password || v.code;
    const qrLoginUrl = `http://${cleanHost}/login?username=${encodeURIComponent(v.code)}&password=${encodeURIComponent(pass)}`;
    const cacheKey = `${cleanHost}:${v.code}:${pass}`;
    const qrDataUrl = generatedQrMap[v.code] || qrCacheRef.current.get(cacheKey) || QR_PLACEHOLDER_SVG;
    const priceDisplay = v.package_price ? `Rp ${Number(v.package_price).toLocaleString('id-ID')}` : 'GRATIS';

    let rendered = activeTemplateHtml;
    rendered = rendered.replace(/\{\{username\}\}/gi, v.code);
    rendered = rendered.replace(/\{\{code\}\}/gi, v.code);
    rendered = rendered.replace(/\{\{password\}\}/gi, pass);
    rendered = rendered.replace(/\{\{price\}\}/gi, priceDisplay);
    rendered = rendered.replace(/\{\{profile_name\}\}/gi, v.profile_name || v.package_name || 'Voucher Hotspot');
    rendered = rendered.replace(/\{\{rate_limit\}\}/gi, v.rate_limit || 'Fast 5G');
    rendered = rendered.replace(/\{\{validity\}\}/gi, v.uptime_limit || v.validity || 'Aktif');
    rendered = rendered.replace(/\{\{hotspot_name\}\}/gi, profile.companyName || 'WIFI HOTSPOT');
    rendered = rendered.replace(/\{\{dns_name\}\}/gi, cleanHost);
    rendered = rendered.replace(/\{\{login_url\}\}/gi, qrLoginUrl);
    rendered = rendered.replace(/\{\{num\}\}/gi, String(index + 1));
    rendered = rendered.replace(/\{\{qr_src\}\}/gi, qrDataUrl);
    rendered = rendered.replace(/\{\{qr_code\}\}/gi, `<img src="${qrDataUrl}" class="voucher-qr" alt="QR Login" />`);

    return rendered;
  };

  return (
    <div className="flex-1 bg-[#F8FAFC] pb-24 lg:pb-8 min-h-screen">
      <HeaderBar
        title="Voucher Hotspot"
        subtitle="Manajemen Voucher, Cetak Template Mikhmon, dan Batch Generator Mikrotik"
        profile={profile}
        t={t}
        onLogout={onLogout}
      />

      <main className="p-4 md:p-8 space-y-6 max-w-7xl mx-auto">
        {/* Toast */}
        {toastMsg && (
          <div className={`p-4 rounded-2xl border flex items-center justify-between shadow-sm animate-fade-in ${
            toastMsg.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}>
            <div className="flex items-center gap-3">
              {toastMsg.type === 'success' ? <CheckCircle2 size={20} /> : <AlertCircle size={20} />}
              <span className="text-sm font-medium">{toastMsg.text}</span>
            </div>
            <button onClick={() => setToastMsg(null)} className="text-xs font-bold underline cursor-pointer">Tutup</button>
          </div>
        )}

        {/* Action Header & Tabs Navigation */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-4 rounded-3xl border border-slate-100 shadow-sm">
          {/* Tabs */}
          <div className="flex items-center gap-2 p-1 bg-slate-100 rounded-2xl">
            <button
              onClick={() => setActiveTab('vouchers')}
              className={`px-4 py-2 rounded-xl text-xs font-extrabold flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === 'vouchers'
                  ? 'bg-white text-slate-800 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Ticket size={15} className={activeTab === 'vouchers' ? 'text-amber-600' : ''} />
              <span>Daftar Voucher</span>
              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-black">{totalItems}</span>
            </button>

            <button
              onClick={() => setActiveTab('batches')}
              className={`px-4 py-2 rounded-xl text-xs font-extrabold flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === 'batches'
                  ? 'bg-white text-slate-800 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Layers size={15} className={activeTab === 'batches' ? 'text-indigo-600' : ''} />
              <span>Rekap Batch</span>
              <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[10px] font-black">{batchSummaries.length}</span>
            </button>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setShowGenerateModal(true)}
              className="px-5 py-2.5 bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 text-white font-extrabold text-xs rounded-2xl shadow-lg shadow-amber-200 flex items-center gap-2 transition-all cursor-pointer"
            >
              <Zap size={16} />
              <span>⚡ Generate Voucher Baru</span>
            </button>

            <button
              onClick={() => {
                setSyncTargetRouterId('');
                setInspectionResult(null);
                setShowMissingList(false);
                setShowSyncModal(true);
              }}
              className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs rounded-2xl shadow-lg shadow-emerald-200 flex items-center gap-2 transition-all cursor-pointer"
              title="Pilih router dan sinkronkan voucher aktif ke MikroTik"
            >
              <RefreshCw size={15} />
              <span>🔄 Sinkronkan ke MikroTik</span>
            </button>

            <button
              onClick={() => {
                setWgRouterId(routers[0]?.id || '');
                setShowWalledGardenModal(true);
              }}
              className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs rounded-2xl shadow-lg shadow-indigo-200 flex items-center gap-2 transition-all cursor-pointer"
              title="Bypass Portal Billing Arbill & E-Wallet ArabPay di Hotspot Walled Garden"
            >
              <ShieldCheck size={15} />
              <span>🛡️ Bypass Portal (Walled Garden)</span>
            </button>

            <button
              onClick={() => {
                setDeployRouterId(routers[0]?.id || '');
                setDeployTargetDir('');
                setDeployActivateProfile(true);
                setDeployResult(null);
                setShowDeployPortalModal(true);
              }}
              className="px-4 py-2.5 bg-sky-600 hover:bg-sky-700 text-white font-extrabold text-xs rounded-2xl shadow-lg shadow-sky-200 flex items-center gap-2 transition-all cursor-pointer"
              title="Upload template portal login MikroTik (arbill1) & setting.js otomatis lalu aktifkan"
            >
              <Server size={15} />
              <span>🚀 Upload Portal Hotspot</span>
            </button>

            <button
              onClick={() => setShowTemplateEditorModal(true)}
              className="px-4 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-extrabold text-xs rounded-2xl flex items-center gap-2 transition-all cursor-pointer shadow-md shadow-amber-500/20 active:scale-95"
              title="Atur dan desain susunan HTML/CSS template cetak voucher ala Mikhmon"
            >
              <Palette size={15} />
              <span>🎨 Desain Template Cetak</span>
            </button>

            <button
              onClick={() => { setPrintBatchId('all'); setShowPrintModal(true); }}
              className="px-4 py-2.5 bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs rounded-2xl flex items-center gap-2 transition-all cursor-pointer shadow-sm"
            >
              <Printer size={15} />
              <span>🖨️ Cetak Voucher</span>
            </button>

            <button
              onClick={fetchData}
              className="p-2.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-2xl transition-all cursor-pointer"
              title="Refresh Data Voucher"
            >
              <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {/* TAB 1: DAFTAR VOUCHER */}
        {activeTab === 'vouchers' && (
          <div className="space-y-4">
            {/* Search & Filter Bar */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-slate-100 shadow-sm">
              <div className="relative flex-1 max-w-md">
                <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Cari kode voucher, no hp, invoice, router..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-sans text-slate-800 focus:bg-white focus:ring-2 focus:ring-amber-500 focus:outline-none transition-all"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Filter Sumber */}
                <select
                  value={filterSource}
                  onChange={(e: any) => setFilterSource(e.target.value)}
                  className="px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-none cursor-pointer"
                >
                  <option value="all">Semua Sumber</option>
                  <option value="admin">🛠️ Generate Admin</option>
                  <option value="customer">📱 Beli Mandiri (Pelanggan)</option>
                </select>

                {/* Filter Status */}
                <select
                  value={filterStatus}
                  onChange={(e: any) => setFilterStatus(e.target.value)}
                  className="px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-none cursor-pointer"
                >
                  <option value="all">Semua Status</option>
                  <option value="used">🟢 Sedang Dipakai (Login)</option>
                  <option value="sold">🟡 Terjual (Belum Login)</option>
                  <option value="available">⚪ Stok Tersedia</option>
                </select>

                {/* Filter Sinkronisasi MikroTik */}
                <select
                  value={filterSync}
                  onChange={(e: any) => setFilterSync(e.target.value)}
                  className="px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-none cursor-pointer"
                >
                  <option value="all">Semua Sinkron</option>
                  <option value="synced">🟢 Tersinkron MikroTik</option>
                  <option value="unsynced">🔴 Belum Masuk MikroTik</option>
                </select>

                {/* Filter Router */}
                <select
                  value={filterRouter}
                  onChange={(e) => setFilterRouter(e.target.value)}
                  className="px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-none cursor-pointer"
                >
                  <option value="all">Semua Router</option>
                  {routers.map(r => (
                    <option key={r.id} value={r.name}>{r.name}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Voucher Table List */}
            {loading ? (
              <div className="p-12 text-center text-slate-400 bg-white rounded-3xl border border-slate-100 flex flex-col items-center gap-3">
                <RefreshCw size={24} className="animate-spin text-amber-500" />
                <span className="text-xs font-semibold">Mengambil daftar voucher hotspot...</span>
              </div>
            ) : filteredVouchers.length === 0 ? (
              <div className="p-12 text-center text-slate-400 bg-white rounded-3xl border border-slate-100 text-xs font-medium">
                Belum ada voucher hotspot terbuat. Klik tombol <strong className="text-slate-700">"⚡ Generate Voucher Baru"</strong> untuk me-generate voucher baru.
              </div>
            ) : (
              <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50/80 border-b border-slate-100 text-slate-500 font-bold uppercase text-[10px] tracking-wider">
                        <th className="py-3.5 px-4">No</th>
                        <th className="py-3.5 px-4">Kode Voucher</th>
                        <th className="py-3.5 px-4">Sumber & Pembeli</th>
                        <th className="py-3.5 px-4">Router & Profile</th>
                        <th className="py-3.5 px-4">Tarif & Paket</th>
                        <th className="py-3.5 px-4">Status & Sinyal Aktif</th>
                        <th className="py-3.5 px-4">Sinkron MikroTik</th>
                        <th className="py-3.5 px-4">Waktu Buat</th>
                        <th className="py-3.5 px-4 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700 font-sans">
                      {paginatedVouchers.map((v, idx) => {
                        const commentMeta = parseVoucherComment(v.comment);
                        const isCustomerBought = commentMeta?.source === 'mandiri' ||
                                                 v.comment?.includes('|mandiri|') ||
                                                 v.batch_id === 'vc-instant-ondemand' ||
                                                 Boolean(v.sold_to) ||
                                                 Boolean(v.invoice_id);
                        const isUsed = Boolean(v.first_login_at) || v.status === 'used';
                        const isSoldNotUsed = (v.status === 'sold' || isCustomerBought) && !isUsed;

                        return (
                          <tr key={v.id} className="hover:bg-slate-50/50 transition-colors">
                            <td className="py-3 px-4 font-mono text-slate-400 text-[11px]">{startIndex + idx + 1}</td>
                            
                            {/* Kode Voucher */}
                            <td className="py-3 px-4">
                              <span className="font-mono font-extrabold text-amber-800 bg-amber-50 px-2.5 py-1 rounded-lg border border-amber-200 text-xs inline-flex items-center gap-1.5">
                                <Ticket size={13} />
                                {v.code}
                              </span>
                              {v.password && v.password !== v.code && (
                                <span className="block text-[10px] font-mono text-slate-400 mt-0.5">
                                  Pass: {v.password}
                                </span>
                              )}
                            </td>

                            {/* Sumber & Pembeli */}
                            <td className="py-3 px-4">
                              {isCustomerBought ? (
                                <div className="flex flex-col gap-0.5">
                                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-sky-700 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-md w-fit">
                                    <Smartphone size={11} className="text-sky-600" />
                                    Beli Mandiri
                                  </span>
                                  <span className="text-[11px] font-mono font-bold text-slate-800">
                                    User: {commentMeta?.creatorId || v.sold_to || 'Pelanggan'}
                                  </span>
                                  {v.invoice_number && (
                                    <span className="text-[9px] font-mono text-slate-400">
                                      #{v.invoice_number}
                                    </span>
                                  )}
                                  {v.comment && (
                                    <span className="text-[9px] font-mono text-slate-400 truncate max-w-[190px]" title={v.comment}>
                                      💬 {v.comment}
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <div className="flex flex-col gap-0.5">
                                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-md w-fit">
                                    <Layers size={11} className="text-indigo-600" />
                                    Generate Admin
                                  </span>
                                  <span className="text-[11px] font-mono font-bold text-slate-800">
                                    Admin: {commentMeta?.creatorId || 'admin'}
                                  </span>
                                  <span className="text-[9px] font-mono text-slate-400">
                                    {v.batch_id || 'Batch'}
                                  </span>
                                  {v.comment && (
                                    <span className="text-[9px] font-mono text-slate-400 truncate max-w-[190px]" title={v.comment}>
                                      💬 {v.comment}
                                    </span>
                                  )}
                                </div>
                              )}
                            </td>

                            {/* Router & Profile */}
                            <td className="py-3 px-4">
                              <span className="font-semibold text-slate-800 block text-xs">📡 {v.router_name || '-'}</span>
                              <span className="font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md text-[10px] mt-0.5 inline-block">
                                {v.profile_name || 'default'}
                              </span>
                            </td>

                            {/* Tarif & Durasi */}
                            <td className="py-3 px-4">
                              {v.package_price ? (
                                <span className="font-bold text-emerald-700 block text-xs">
                                  Rp {Number(v.package_price).toLocaleString('id-ID')}
                                </span>
                              ) : (
                                <span className="text-slate-400 font-mono text-[11px]">{v.rate_limit || '-'}</span>
                              )}
                              <span className="text-[10px] text-slate-400">
                                {v.uptime_limit || v.validity_iso || '1 Hari'}
                              </span>
                            </td>

                            {/* Status & Sinyal Aktif / Tanda Pemakaian */}
                            <td className="py-3 px-4">
                              {isUsed ? (
                                <div className="flex flex-col gap-0.5">
                                  <span className="inline-flex items-center gap-1.5 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md w-fit">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                                    Sedang Dipakai
                                  </span>
                                  <span className="text-[10px] text-slate-500 font-mono flex items-center gap-1 mt-0.5">
                                    <Clock size={10} className="text-slate-400" />
                                    Login: {new Date(v.first_login_at!).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' })}
                                  </span>
                                  {v.mac_address && (
                                    <span className="text-[10px] text-slate-500 font-mono flex items-center gap-1">
                                      <Smartphone size={10} className="text-slate-400" />
                                      MAC: {v.mac_address}
                                    </span>
                                  )}
                                  {v.ip_address && (
                                    <span className="text-[10px] text-slate-400 font-mono">
                                      IP: {v.ip_address}
                                    </span>
                                  )}
                                  {v.expired_at && (
                                    <span className="text-[10px] text-rose-600 font-mono font-medium">
                                      Exp: {new Date(v.expired_at).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' })}
                                    </span>
                                  )}
                                </div>
                              ) : isSoldNotUsed ? (
                                <div className="flex flex-col gap-0.5">
                                  <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md w-fit">
                                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                                    Terjual (Belum Login)
                                  </span>
                                  {v.sold_at && (
                                    <span className="text-[10px] text-slate-400 font-mono">
                                      Beli: {new Date(v.sold_at).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' })}
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-600 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md w-fit">
                                  <span className="w-1.5 h-1.5 rounded-full bg-slate-400"></span>
                                  Stok Tersedia
                                </span>
                              )}
                            </td>

                            {/* Status MikroTik */}
                            <td className="py-3 px-4">
                              {v.is_synced ? (
                                <div className="flex flex-col gap-0.5">
                                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md w-fit">
                                    <CheckCircle2 size={11} className="text-emerald-600" />
                                    Tersinkron
                                  </span>
                                  {v.last_synced_at && (
                                    <span className="text-[9px] font-mono text-slate-400">
                                      {new Date(v.last_synced_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <div className="flex flex-col gap-1">
                                  <span
                                    className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-md w-fit"
                                    title={v.sync_error || 'Belum masuk ke router MikroTik'}
                                  >
                                    <AlertCircle size={11} className="text-rose-600" />
                                    Belum Masuk
                                  </span>
                                  <button
                                    onClick={() => handleSyncSingleVoucher(v.id)}
                                    disabled={syncingId === v.id}
                                    className="text-[9px] font-bold text-indigo-600 hover:text-indigo-800 underline flex items-center gap-1 cursor-pointer w-fit"
                                    title="Kirim ulang voucher ini ke router MikroTik"
                                  >
                                    <RefreshCw size={9} className={syncingId === v.id ? 'animate-spin' : ''} />
                                    <span>Sync Ulang</span>
                                  </button>
                                </div>
                              )}
                            </td>

                            {/* Waktu Buat */}
                            <td className="py-3 px-4 font-mono text-slate-400 text-[11px]">
                              {new Date(v.created_at).toLocaleString('id-ID')}
                            </td>

                            {/* Aksi */}
                            <td className="py-3 px-4 text-right">
                              <button
                                onClick={() => handleDeleteBatch(v.batch_id)}
                                className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg transition-all cursor-pointer"
                                title="Hapus Batch ini"
                              >
                                <Trash2 size={14} />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>

                  {/* Pagination Footer */}
                  <div className="px-5 py-4 bg-slate-50/70 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-600 font-sans">
                    <div className="flex items-center gap-2">
                      <span className="text-slate-400 font-medium">Tampilkan</span>
                      <select
                        value={itemsPerPage}
                        onChange={(e) => { setItemsPerPage(Number(e.target.value)); setCurrentPage(1); }}
                        className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-700 focus:outline-none"
                      >
                        <option value={10}>10</option>
                        <option value={25}>25</option>
                        <option value={50}>50</option>
                        <option value={100}>100</option>
                      </select>
                      <span className="text-slate-400 font-medium">per halaman</span>
                      <span className="text-slate-400 font-medium ml-2">
                        (Menampilkan <strong className="text-slate-700">{totalItems > 0 ? startIndex + 1 : 0}-{endIndex}</strong> dari <strong className="text-slate-700">{totalItems}</strong> data)
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                        disabled={currentPage === 1}
                        className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-all"
                      >
                        ‹ Prev
                      </button>

                      <div className="flex items-center gap-1">
                        {Array.from({ length: totalPages }, (_, i) => i + 1)
                          .filter(page => page === 1 || page === totalPages || Math.abs(page - currentPage) <= 1)
                          .map((page, idx, arr) => (
                            <React.Fragment key={page}>
                              {idx > 0 && arr[idx - 1] !== page - 1 && (
                                <span className="px-1 text-slate-400 font-bold">...</span>
                              )}
                              <button
                                onClick={() => setCurrentPage(page)}
                                className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                                  currentPage === page
                                    ? 'bg-amber-600 text-white shadow-sm'
                                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                                }`}
                              >
                                {page}
                              </button>
                            </React.Fragment>
                          ))}
                      </div>

                      <button
                        onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                        disabled={currentPage === totalPages || totalItems === 0}
                        className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-all"
                      >
                        Next ›
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: REKAP BATCH VOUCHER */}
        {activeTab === 'batches' && (
          <div className="space-y-4">
            {batchSummaries.length === 0 ? (
              <div className="p-12 text-center text-slate-400 bg-white rounded-3xl border border-slate-100 text-xs font-medium">
                Belum ada batch voucher yang di-generate.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {batchSummaries.map(b => (
                  <div key={b.batch_id} className="bg-white rounded-3xl border border-slate-100 p-5 shadow-sm space-y-4 hover:shadow-md transition-all">
                    <div className="flex justify-between items-start border-b border-slate-100 pb-3">
                      <div>
                        <span className="text-[10px] text-slate-400 uppercase font-mono font-bold tracking-wider">BATCH ID</span>
                        <h4 className="font-mono font-extrabold text-amber-700 text-sm">{b.batch_id}</h4>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-slate-100 font-bold text-[11px] text-slate-700">
                        {b.count} Voucher
                      </span>
                    </div>

                    <div className="space-y-1.5 text-xs text-slate-600">
                      <div className="flex justify-between">
                        <span className="text-slate-400 font-medium">Server Router:</span>
                        <span className="font-bold text-slate-800">{b.router_name}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400 font-medium">Profile Hotspot:</span>
                        <span className="font-bold text-indigo-600">{b.profile_name}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400 font-medium">Total Nilai Batch:</span>
                        <span className="font-bold text-emerald-600">Rp {(b.package_price * b.count).toLocaleString('id-ID')}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400 font-medium">Waktu Generate:</span>
                        <span className="font-mono text-[10px] text-slate-500">{new Date(b.created_at).toLocaleString('id-ID')}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                      <button
                        onClick={() => { setPrintBatchId(b.batch_id); setShowPrintModal(true); }}
                        className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer transition-all"
                      >
                        <Printer size={13} />
                        <span>Cetak Batch</span>
                      </button>

                      <button
                        onClick={() => handleDeleteBatch(b.batch_id)}
                        className="p-2 text-rose-600 hover:bg-rose-50 rounded-xl transition-all cursor-pointer"
                        title="Hapus Batch"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* MODAL POPUP: GENERATE VOUCHER BARU */}
      {showGenerateModal && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="bg-white rounded-3xl border border-slate-100 w-full max-w-lg shadow-2xl overflow-hidden animate-slide-up max-h-[92vh] flex flex-col">
            <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50/50 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center border border-amber-100">
                  <Zap size={20} />
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-800">Generate Voucher Hotspot Baru</h3>
                  <p className="text-xs text-slate-400">Username & Password Sama Auto-Sync ke Mikrotik</p>
                </div>
              </div>
              <button onClick={() => setShowGenerateModal(false)} className="text-slate-400 hover:text-slate-600 font-bold text-xl cursor-pointer">&times;</button>
            </div>

            <form onSubmit={handleGenerateVouchers} className="p-6 space-y-4 overflow-y-auto flex-1">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Server Router Mikrotik *</label>
                  <select
                    value={selectedRouterId}
                    onChange={(e) => setSelectedRouterId(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none"
                  >
                    {routers.map(r => (
                      <option key={r.id} value={r.id}>{r.name} ({r.ip_address})</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Pilih Paket Internet (Voucher) *</label>
                  <select
                    value={selectedProfileId}
                    onChange={(e) => setSelectedProfileId(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none"
                  >
                    {availableHotspotProfiles.length === 0 ? (
                      <option value="">Tidak ada Paket Internet Voucher di Router ini</option>
                    ) : (
                      availableHotspotProfiles.map(p => (
                        <option key={p.id} value={p.id}>
                          📦 {p.package_name || p.name} - Rp {p.package_price ? p.package_price.toLocaleString('id-ID') : '0'} ({p.rate_limit || 'Full Speed'})
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Jumlah Generate Voucher *</label>
                <input
                  type="number"
                  required
                  min="1"
                  max="200"
                  placeholder="10"
                  value={count}
                  onChange={(e) => setCount(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-800 focus:bg-white focus:ring-2 focus:ring-amber-500 focus:outline-none"
                />
                <span className="text-[10px] text-slate-400 mt-1 block">Maksimal 200 voucher per 1x generate</span>
              </div>

              <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-2xl space-y-3">
                <div className="text-[11px] font-bold text-amber-900">Format & Custom Kode Voucher</div>
                
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-700 mb-1">Panjang Kode</label>
                    <select
                      value={codeLength}
                      onChange={(e) => setCodeLength(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-amber-200 rounded-lg text-xs font-mono font-bold"
                    >
                      <option value="4">4 Karakter</option>
                      <option value="5">5 Karakter</option>
                      <option value="6">6 Karakter</option>
                      <option value="8">8 Karakter</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-700 mb-1">Prefix</label>
                    <input
                      type="text"
                      placeholder="Contoh: VC-"
                      value={codePrefix}
                      onChange={(e) => setCodePrefix(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-amber-200 rounded-lg text-xs font-mono font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-700 mb-1">Karakter</label>
                    <select
                      value={charType}
                      onChange={(e) => setCharType(e.target.value as any)}
                      className="w-full px-2.5 py-1.5 bg-white border border-amber-200 rounded-lg text-[11px] font-bold"
                    >
                      <option value="lower">abc123 (Kecil)</option>
                      <option value="upper">ABC123 (Besar)</option>
                      <option value="numbers">123456 (Angka)</option>
                      <option value="mixed">aBc123 (Mix)</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-100 shrink-0">
                <button type="button" onClick={() => setShowGenerateModal(false)} className="px-4 py-2.5 text-xs font-bold text-slate-500 hover:bg-slate-50 rounded-xl">Batal</button>
                <button type="submit" disabled={submitLoading || availableHotspotProfiles.length === 0} className="px-5 py-2.5 text-xs font-bold text-white bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 rounded-xl shadow-md flex items-center gap-2 disabled:opacity-50">
                  {submitLoading && <RefreshCw size={14} className="animate-spin" />}
                  <span>{submitLoading ? 'Generating & Syncing...' : `⚡ Generate ${count} Voucher`}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Cetak Voucher (Mikhmon Style Template with Custom HTML/CSS Engine) */}
      {showPrintModal && (
        <div id="voucher-print-modal" className="fixed inset-0 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 z-50 animate-fade-in print:p-0 print:bg-white print:static print:overflow-visible">
          <div id="voucher-print-card-wrapper" className="bg-white rounded-3xl border border-slate-200 w-full max-w-6xl shadow-2xl overflow-hidden flex flex-col max-h-[95vh] print:max-h-none print:shadow-none print:border-none print:rounded-none">
            {/* Header Toolbar (Hidden when printing) */}
            <div className="p-4 bg-slate-900 text-white flex flex-wrap justify-between items-center gap-3 shrink-0 print:hidden border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center">
                  <Printer size={18} />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-extrabold text-sm text-white">Cetak Voucher Hotspot</span>
                    <span className="text-[10px] font-bold bg-amber-500 text-slate-950 px-2 py-0.5 rounded-full">
                      {VOUCHER_TEMPLATE_PRESETS.find(p => p.id === activeTemplateId)?.name || 'Custom'}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-400">
                    Menampilkan {printVouchersList.length} dari {rawPrintVouchers.length} voucher siap cetak
                  </span>
                </div>
              </div>

              {/* Print Configuration Controls */}
              <div className="flex flex-wrap items-center gap-2">
                {/* Pilih Batch Dropdown */}
                <div className="flex items-center gap-1.5 bg-slate-800/90 px-2.5 py-1.5 rounded-xl border border-slate-700">
                  <Layers size={14} className="text-amber-400 shrink-0" />
                  <span className="text-[11px] text-slate-300 font-semibold hidden lg:inline">Batch:</span>
                  <select
                    value={printBatchId}
                    onChange={(e) => setPrintBatchId(e.target.value)}
                    className="bg-slate-950 text-amber-300 font-bold text-xs rounded border border-slate-700 px-2 py-1 focus:outline-none focus:border-amber-400 cursor-pointer max-w-[130px] sm:max-w-[160px] truncate"
                  >
                    <option value="all">Semua ({filteredVouchers.length} vc)</option>
                    {batchSummaries.map((b) => (
                      <option key={b.batch_id} value={b.batch_id}>
                        {b.profile_name} ({b.count} vc)
                      </option>
                    ))}
                  </select>
                </div>

                {/* Pilih Limit Cetak */}
                <div className="flex items-center gap-1.5 bg-slate-800/90 px-2.5 py-1.5 rounded-xl border border-slate-700">
                  <span className="text-[11px] text-slate-300 font-semibold hidden md:inline">Jumlah:</span>
                  <select
                    value={printLimit}
                    onChange={(e) => setPrintLimit(Number(e.target.value))}
                    className="bg-slate-950 text-amber-300 font-bold text-xs rounded border border-slate-700 px-2 py-1 focus:outline-none focus:border-amber-400 cursor-pointer"
                  >
                    <option value={30}>30 Voucher (10 lembar A4)</option>
                    <option value={60}>60 Voucher (20 lembar A4)</option>
                    <option value={100}>100 Voucher</option>
                    <option value={200}>200 Voucher</option>
                    <option value={0}>Cetak Semua ({rawPrintVouchers.length})</option>
                  </select>
                </div>

                {/* Pilih Desain Template Dropdown */}
                <div className="flex items-center gap-1.5 bg-slate-800/90 px-2.5 py-1.5 rounded-xl border border-slate-700">
                  <Palette size={14} className="text-amber-400 shrink-0" />
                  <span className="text-[11px] text-slate-300 font-semibold hidden md:inline">Template:</span>
                  <select
                    value={activeTemplateId}
                    onChange={(e) => handleSelectPrintPreset(e.target.value)}
                    className="bg-slate-950 text-amber-300 font-bold text-xs rounded border border-slate-700 px-2 py-1 focus:outline-none focus:border-amber-400 cursor-pointer max-w-[120px] sm:max-w-none truncate"
                  >
                    {VOUCHER_TEMPLATE_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                    <option value="custom">✏️ Template Kustom Saya</option>
                  </select>
                </div>

                {/* Tombol Buka Editor HTML/CSS */}
                <button
                  type="button"
                  onClick={() => setShowTemplateEditorModal(true)}
                  className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/40 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                  title="Desain dan ubah susunan kode HTML/CSS template ini"
                >
                  <Sliders size={13} />
                  <span className="hidden sm:inline">Desain / Edit Template</span>
                </button>

                {/* Input DNS / Hostname */}
                <div className="flex items-center gap-1.5 bg-slate-800/90 px-2.5 py-1.5 rounded-xl border border-slate-700">
                  <span className="text-[11px] text-slate-300 font-semibold">DNS:</span>
                  <input 
                    type="text"
                    value={printDnsOrIp}
                    onChange={(e) => setPrintDnsOrIp(e.target.value)}
                    placeholder="ar.net"
                    className="w-20 sm:w-24 px-2 py-0.5 bg-slate-950 text-amber-300 font-mono text-xs rounded border border-slate-700 focus:outline-none focus:border-amber-400"
                    title="Domain login hotspot (misal: ar.net)"
                  />
                </div>

                {/* Tombol Cetak Langsung */}
                <button
                  onClick={() => window.print()}
                  disabled={isGeneratingQr}
                  className="px-4 py-2 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 disabled:opacity-60 text-slate-950 font-extrabold text-xs rounded-xl flex items-center gap-1.5 shadow-lg shadow-amber-500/20 transition-all cursor-pointer disabled:cursor-wait active:scale-95"
                >
                  {isGeneratingQr ? (
                    <>
                      <RefreshCw size={14} className="animate-spin text-slate-950" />
                      <span>Menyiapkan QR ({qrProgress.current}/{qrProgress.total})...</span>
                    </>
                  ) : (
                    <>
                      <Printer size={15} />
                      <span>Print / Cetak Sekarang</span>
                    </>
                  )}
                </button>
                <button onClick={() => setShowPrintModal(false)} className="text-slate-400 hover:text-white font-bold text-2xl cursor-pointer ml-1 leading-none">&times;</button>
              </div>
            </div>

            {/* Voucher Cards Grid with Scoped Template Styles */}
            <div id="voucher-print-grid-container" className="p-6 overflow-y-auto flex-1 bg-slate-100 print:bg-white print:p-0 print:overflow-visible">
              <style dangerouslySetInnerHTML={{ __html: activeTemplateCss }} />
              <div className="voucher-grid">
                {printVouchersList.map((v, i) => (
                  <div 
                    key={v.id} 
                    dangerouslySetInnerHTML={{ __html: compilePrintVoucherHtml(v, i) }} 
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
      {/* MODAL POPUP: SINKRONISASI MIKROTIK */}
      {showSyncModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="bg-white rounded-3xl border border-slate-100 w-full max-w-xl shadow-2xl overflow-hidden animate-slide-up flex flex-col max-h-[92vh]">
            {/* Header */}
            <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50/50 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-100 shadow-sm">
                  <RefreshCw size={20} className={syncing || inspecting ? 'animate-spin' : ''} />
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-800">Sinkronisasi Voucher ke MikroTik</h3>
                  <p className="text-xs text-slate-400">Pemeriksaan live MikroTik & sinkronisasi voucher aktif</p>
                </div>
              </div>
              <button 
                onClick={() => !syncing && setShowSyncModal(false)} 
                disabled={syncing}
                className="text-slate-400 hover:text-slate-600 font-bold text-xl cursor-pointer disabled:opacity-40"
              >
                &times;
              </button>
            </div>

            {/* Content */}
            <div className="p-6 space-y-4 overflow-y-auto flex-1">
              {/* Select Router & Live Check Trigger */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-xs font-bold text-slate-700">
                    Pilih Target Router MikroTik
                  </label>
                  {syncTargetRouterId && (
                    <button
                      type="button"
                      onClick={() => inspectMikrotikLive()}
                      disabled={inspecting || syncing}
                      className="text-[11px] font-bold text-emerald-700 hover:text-emerald-800 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      title="Periksa ulang data user langsung di router MikroTik"
                    >
                      <RefreshCw size={12} className={inspecting ? 'animate-spin' : ''} />
                      <span>{inspecting ? 'Memeriksa MikroTik...' : '🔍 Periksa MikroTik'}</span>
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Server size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <select
                    value={syncTargetRouterId}
                    onChange={(e) => setSyncTargetRouterId(e.target.value)}
                    disabled={syncing || inspecting}
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-700 focus:bg-white focus:border-emerald-500 focus:outline-none transition-all cursor-pointer"
                  >
                    <option value="">-- Silakan Pilih Router MikroTik --</option>
                    <option value="all">🌐 Semua Router MikroTik ({routers.length} Router)</option>
                    {routers.map(r => (
                      <option key={r.id} value={r.id}>
                        ⚡ {r.name} ({r.ip_address || 'MikroTik'})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* State saat router belum dipilih */}
              {!syncTargetRouterId ? (
                <div className="p-8 border-2 border-dashed border-slate-200 rounded-3xl text-center space-y-2 bg-slate-50/50">
                  <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto border border-amber-100">
                    <Server size={22} />
                  </div>
                  <h4 className="font-bold text-sm text-slate-800">Silakan Pilih Router MikroTik</h4>
                  <p className="text-xs text-slate-400 max-w-sm mx-auto">
                    Pilih target router pada dropdown di atas untuk memulai pemeriksaan kondisi user voucher secara real-time ke MikroTik.
                  </p>
                </div>
              ) : (
                <>
                  {/* Status Loading Pemeriksaan */}
                  {inspecting && !inspectionResult && (
                    <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl flex items-center justify-center gap-3 text-xs text-slate-600">
                      <RefreshCw size={16} className="animate-spin text-emerald-600" />
                      <span>Menghubungi router MikroTik dan memeriksa voucher aktif...</span>
                    </div>
                  )}

                  {/* Status Koneksi Router Live */}
                  {inspectionResult && inspectionResult.routers_status.length > 0 && (
                    <div className="p-2.5 bg-slate-50 border border-slate-200/70 rounded-2xl flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span className={`w-2.5 h-2.5 rounded-full ${
                          inspectionResult.routers_status[0]?.status === 'online' ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'
                        }`} />
                        <span className="font-bold text-slate-700">
                          {inspectionResult.routers_status[0]?.status === 'online' ? 'MikroTik Terhubung (Live)' : 'Router Tidak Terjangkau'}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-500 font-mono">
                        {inspectionResult.routers_status[0]?.router_name} • {inspectionResult.routers_status[0]?.total_users_in_mikrotik ?? 0} user di router
                      </span>
                    </div>
                  )}

                  {/* Real-time Comparison Stats Cards */}
                  <div className="grid grid-cols-3 gap-3">
                    <div className="p-3.5 bg-slate-50 border border-slate-100 rounded-2xl text-center">
                      <span className="text-[10px] font-bold text-slate-400 block uppercase">Aktif di Sistem</span>
                      <span className="text-lg font-black text-slate-800">
                        {inspectionResult ? inspectionResult.total_active_db : syncStats.total}
                      </span>
                      <span className="text-[9px] text-slate-500 block">voucher aktif</span>
                    </div>
                    <div className="p-3.5 bg-emerald-50/70 border border-emerald-200 rounded-2xl text-center">
                      <span className="text-[10px] font-bold text-emerald-600 block uppercase">Ada di MikroTik</span>
                      <span className="text-lg font-black text-emerald-700">
                        {inspectionResult ? inspectionResult.found_in_mikrotik : syncStats.synced}
                      </span>
                      <span className="text-[9px] text-emerald-600/80 block">valid di router</span>
                    </div>
                    <div className={`p-3.5 rounded-2xl text-center border transition-all ${
                      (inspectionResult ? inspectionResult.missing_in_mikrotik : syncStats.unsynced) > 0
                        ? 'bg-rose-50 border-rose-200 text-rose-700'
                        : 'bg-emerald-50/50 border-slate-100 text-slate-700'
                    }`}>
                      <span className="text-[10px] font-bold block uppercase">
                        {(inspectionResult ? inspectionResult.missing_in_mikrotik : syncStats.unsynced) > 0 ? 'Hilang / Belum Ada' : 'Belum Sync'}
                      </span>
                      <span className={`text-lg font-black ${
                        (inspectionResult ? inspectionResult.missing_in_mikrotik : syncStats.unsynced) > 0 ? 'text-rose-700' : 'text-slate-800'
                      }`}>
                        {inspectionResult ? inspectionResult.missing_in_mikrotik : syncStats.unsynced}
                      </span>
                      <span className="text-[9px] block opacity-80">
                        {(inspectionResult ? inspectionResult.missing_in_mikrotik : syncStats.unsynced) > 0 ? 'perlu disinkronkan' : 'di MikroTik'}
                      </span>
                    </div>
                  </div>

                  {/* Detail Voucher yang Hilang di MikroTik */}
                  {inspectionResult && inspectionResult.missing_in_mikrotik > 0 && (
                    <div className="p-3.5 bg-rose-50/90 border border-rose-200 rounded-2xl space-y-2.5 animate-fade-in">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <AlertCircle size={16} className="text-rose-600 shrink-0" />
                          <span className="text-xs font-bold text-rose-900">
                            {inspectionResult.missing_in_mikrotik} Voucher Aktif Belum Ada / Hilang di MikroTik!
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowMissingList(prev => !prev)}
                          className="px-2.5 py-1 bg-white border border-rose-200 hover:bg-rose-100/50 text-rose-700 text-[11px] font-extrabold rounded-xl flex items-center gap-1.5 transition-all cursor-pointer shrink-0 shadow-sm"
                        >
                          {showMissingList ? <EyeOff size={13} /> : <Eye size={13} />}
                          <span>{showMissingList ? 'Tutup Daftar' : 'Lihat Daftar Voucher'}</span>
                        </button>
                      </div>

                      {showMissingList && (
                        <div className="max-h-52 overflow-y-auto rounded-xl border border-rose-200 bg-white p-2 shadow-inner">
                          <table className="w-full text-left text-[11px]">
                            <thead>
                              <tr className="border-b border-slate-100 text-slate-400 font-bold uppercase text-[9px] tracking-wider">
                                <th className="pb-1.5 pl-2">No</th>
                                <th className="pb-1.5">Kode Voucher</th>
                                <th className="pb-1.5">Profil Paket</th>
                                <th className="pb-1.5">Harga</th>
                                <th className="pb-1.5">Status</th>
                                <th className="pb-1.5 pr-2 text-right">Aksi</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 font-medium">
                              {inspectionResult.missing_vouchers.map((mv, idx) => (
                                <tr key={mv.id} className="hover:bg-rose-50/40">
                                  <td className="py-1.5 pl-2 text-slate-400 font-mono text-[10px]">{idx + 1}</td>
                                  <td className="py-1.5 font-mono font-bold text-slate-900">{mv.code}</td>
                                  <td className="py-1.5 text-indigo-600 font-semibold">{mv.profile_name}</td>
                                  <td className="py-1.5 text-slate-700 font-mono">Rp {mv.package_price.toLocaleString('id-ID')}</td>
                                  <td className="py-1.5">
                                    <span className={`px-2 py-0.5 rounded-full text-[9px] font-black ${
                                      mv.status === 'active' ? 'bg-amber-100 text-amber-800' :
                                      mv.status === 'sold' ? 'bg-indigo-100 text-indigo-800' : 'bg-slate-100 text-slate-700'
                                    }`}>
                                      {mv.status}
                                    </span>
                                  </td>
                                  <td className="py-1.5 pr-2 text-right">
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        await handleSyncSingleVoucher(mv.id);
                                        await inspectMikrotikLive(syncTargetRouterId);
                                      }}
                                      disabled={syncingId === mv.id}
                                      className="px-2 py-0.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[10px] font-bold rounded-lg cursor-pointer disabled:opacity-50 transition-all"
                                      title="Sinkronkan hanya voucher ini ke MikroTik"
                                    >
                                      {syncingId === mv.id ? '...' : '+ Sync'}
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}

                  {/* All Synced Green Callout */}
                  {inspectionResult && inspectionResult.missing_in_mikrotik === 0 && inspectionResult.total_active_db > 0 && (
                    <div className="p-3 bg-emerald-50/90 border border-emerald-200 rounded-2xl flex items-center gap-2 text-xs text-emerald-800 font-semibold">
                      <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                      <span>Semua {inspectionResult.total_active_db} voucher aktif di sistem sudah ada dan cocok di router MikroTik!</span>
                    </div>
                  )}
                </>
              )}

              {/* Info Note */}
              <div className="p-3 bg-blue-50/70 border border-blue-100 rounded-2xl flex items-start gap-2.5">
                <AlertCircle size={15} className="text-blue-600 shrink-0 mt-0.5" />
                <div className="text-[11px] text-blue-800 leading-relaxed">
                  <p className="font-bold mb-0.5">Ketentuan Sinkronisasi Otomatis:</p>
                  <ul className="list-disc list-inside space-y-0.5 text-blue-700 text-[10.5px]">
                    <li>Hanya voucher <strong>aktif</strong> (belum login, terjual, atau sedang aktif belum expired) yang akan dikirim ke MikroTik.</li>
                    <li>Voucher yang sudah <strong>expired</strong> diabaikan dan tidak akan dimasukkan ke MikroTik.</li>
                    <li>Jika user sudah ada di MikroTik, komentar dan profile akan diperbarui tanpa memutus sesi aktif user.</li>
                  </ul>
                </div>
              </div>
            </div>

            {/* Footer Buttons */}
            <div className="p-5 border-t border-slate-100 flex items-center justify-between bg-slate-50/50 shrink-0">
              <button
                type="button"
                onClick={() => inspectMikrotikLive()}
                disabled={!syncTargetRouterId || inspecting || syncing}
                className="px-3 py-2 bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <RefreshCw size={13} className={inspecting ? 'animate-spin' : ''} />
                <span>Cek Ulang</span>
              </button>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowSyncModal(false)}
                  disabled={syncing}
                  className="px-4 py-2.5 bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 font-bold text-xs rounded-xl transition-all cursor-pointer disabled:opacity-40"
                >
                  Tutup
                </button>

                <button
                  type="button"
                  onClick={handleSyncAllActiveVouchers}
                  disabled={!syncTargetRouterId || syncing || inspecting || (inspectionResult ? inspectionResult.total_active_db === 0 : syncStats.total === 0)}
                  className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-extrabold text-xs rounded-xl shadow-lg shadow-emerald-200 flex items-center gap-2 transition-all cursor-pointer"
                >
                  <RefreshCw size={14} className={syncing ? 'animate-spin' : ''} />
                  <span>
                    {!syncTargetRouterId 
                      ? 'Pilih Router Dahulu' 
                      : syncing 
                        ? 'Sedang Menyinkronkan...' 
                        : (inspectionResult && inspectionResult.missing_in_mikrotik > 0
                            ? `Sinkronkan ${inspectionResult.missing_in_mikrotik} Voucher ke MikroTik`
                            : 'Mulai Sinkronisasi'
                          )
                    }
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* MODAL POPUP: HOTSPOT WALLED GARDEN (BYPASS BILLING & ARABPAY) */}
      {showWalledGardenModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="bg-white rounded-3xl border border-slate-100 w-full max-w-xl shadow-2xl overflow-hidden animate-slide-up flex flex-col max-h-[92vh]">
            {/* Header */}
            <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-indigo-50/40 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-indigo-100 text-indigo-700 flex items-center justify-center border border-indigo-200 shadow-sm">
                  <ShieldCheck size={22} />
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-800">Hotspot Walled Garden</h3>
                  <p className="text-xs text-slate-500">Bypass akses Billing Arbill & E-Wallet ArabPay sebelum login</p>
                </div>
              </div>
              <button 
                onClick={() => !wgActionLoading && setShowWalledGardenModal(false)} 
                disabled={wgActionLoading}
                className="text-slate-400 hover:text-slate-600 font-bold text-xl cursor-pointer disabled:opacity-40"
              >
                &times;
              </button>
            </div>

            {/* Content */}
            <div className="p-6 space-y-4 overflow-y-auto flex-1">
              {/* Select Router */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Pilih Target Router MikroTik
                </label>
                <div className="relative">
                  <Server size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <select
                    value={wgRouterId}
                    onChange={(e) => setWgRouterId(e.target.value)}
                    disabled={wgActionLoading || wgLoading}
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-700 focus:bg-white focus:border-indigo-500 focus:outline-none transition-all cursor-pointer"
                  >
                    {routers.map(r => (
                      <option key={r.id} value={r.id}>
                        ⚡ {r.name} ({r.ip_address || 'MikroTik'})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Status Box */}
              {wgLoading ? (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl flex items-center justify-center gap-2 text-xs text-slate-500">
                  <RefreshCw size={15} className="animate-spin text-indigo-600" />
                  <span>Memeriksa status Walled Garden di MikroTik...</span>
                </div>
              ) : wgStatus?.is_configured ? (
                <div className="p-3.5 bg-emerald-50/80 border border-emerald-200 rounded-2xl flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="w-3 h-3 rounded-full bg-emerald-500 animate-pulse"></span>
                    <div>
                      <h5 className="font-bold text-xs text-emerald-900">Walled Garden Aktif di MikroTik</h5>
                      <p className="text-[11px] text-emerald-700 mt-0.5">
                        {wgStatus.entries.length} Rule Bypass Terpasang (Domain & IP)
                      </p>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 bg-emerald-100 text-emerald-800 text-[10px] font-black rounded-full uppercase tracking-wider">
                    Aktif
                  </span>
                </div>
              ) : (
                <div className="p-3.5 bg-amber-50/80 border border-amber-200 rounded-2xl flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="w-3 h-3 rounded-full bg-amber-500"></span>
                    <div>
                      <h5 className="font-bold text-xs text-amber-900">Walled Garden Belum Aktif</h5>
                      <p className="text-[11px] text-amber-700 mt-0.5">
                        Pelanggan Hotspot belum bisa membuka billing & wallet jika belum login
                      </p>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 bg-amber-100 text-amber-800 text-[10px] font-black rounded-full uppercase tracking-wider">
                    Belum Pasang
                  </span>
                </div>
              )}

              {/* Bypassed Targets Preview & Per-Point Controls */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-slate-700">
                    Daftar Rule & Status Per Poin:
                  </label>
                  <span className="text-[10.5px] text-slate-400">
                    Bisa pasang / cabut satuan atau sekaligus
                  </span>
                </div>

                <div className="space-y-2">
                  {/* Poin 1: Arbill Billing */}
                  {(() => {
                    const pattern = wgStatus?.env_billing_host ? `*${wgStatus.env_billing_host}*` : '*arbill*';
                    const active = isPoinActive(pattern) || isPoinActive('*arbill*');
                    const isLoading = activeSingleHost === pattern || activeSingleHost === '*arbill*';
                    return (
                      <div className={`p-3 rounded-2xl border flex items-center justify-between gap-3 transition-all ${
                        active ? 'bg-emerald-50/40 border-emerald-200' : 'bg-slate-50 border-slate-200/80'
                      }`}>
                        <div className="flex items-start gap-2.5 min-w-0">
                          <Globe size={16} className={active ? 'text-emerald-600 shrink-0 mt-0.5' : 'text-slate-400 shrink-0 mt-0.5'} />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-slate-800 font-mono text-xs truncate">{pattern}</span>
                              <span className={`px-1.5 py-0.2 text-[9px] font-bold rounded-full ${
                                active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                              }`}>
                                {active ? 'Aktif' : 'Belum'}
                              </span>
                            </div>
                            <p className="text-[10.5px] text-slate-500 truncate">
                              Portal Web Billing & Kasir POS (<code className="text-indigo-600 font-medium">{wgStatus?.env_billing_host || 'arbill.arabpay.my.id'}</code>)
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleToggleSingleHost(pattern, active)}
                          disabled={isLoading || wgActionLoading || wgLoading}
                          className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer shrink-0 disabled:opacity-50 ${
                            active 
                              ? 'bg-white border border-rose-200 text-rose-700 hover:bg-rose-50' 
                              : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm'
                          }`}
                        >
                          {isLoading ? '...' : (active ? 'Cabut' : '+ Sinkron')}
                        </button>
                      </div>
                    );
                  })()}

                  {/* Poin 2: ArabPay E-Wallet & SSO */}
                  {(() => {
                    const pattern = wgStatus?.env_wallet_url ? `*${wgStatus.env_wallet_url.replace(/^https?:\/\//i, '').replace(/\/.*$/, '')}*` : '*arabpay.my.id*';
                    const active = isPoinActive(pattern) || isPoinActive('*arabpay.my.id*');
                    const isLoading = activeSingleHost === pattern || activeSingleHost === '*arabpay.my.id*';
                    return (
                      <div className={`p-3 rounded-2xl border flex items-center justify-between gap-3 transition-all ${
                        active ? 'bg-emerald-50/40 border-emerald-200' : 'bg-slate-50 border-slate-200/80'
                      }`}>
                        <div className="flex items-start gap-2.5 min-w-0">
                          <CreditCard size={16} className={active ? 'text-emerald-600 shrink-0 mt-0.5' : 'text-slate-400 shrink-0 mt-0.5'} />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-slate-800 font-mono text-xs truncate">{pattern}</span>
                              <span className={`px-1.5 py-0.2 text-[9px] font-bold rounded-full ${
                                active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                              }`}>
                                {active ? 'Aktif' : 'Belum'}
                              </span>
                            </div>
                            <p className="text-[10.5px] text-slate-500 truncate">
                              Platform E-Wallet ArabPay, OAuth SSO, & Saldo (<code className="text-emerald-600 font-medium">{wgStatus?.env_wallet_url || 'https://arabpay.my.id'}</code>)
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleToggleSingleHost(pattern, active)}
                          disabled={isLoading || wgActionLoading || wgLoading}
                          className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer shrink-0 disabled:opacity-50 ${
                            active 
                              ? 'bg-white border border-rose-200 text-rose-700 hover:bg-rose-50' 
                              : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm'
                          }`}
                        >
                          {isLoading ? '...' : (active ? 'Cabut' : '+ Sinkron')}
                        </button>
                      </div>
                    );
                  })()}

                  {/* Poin 3: Wildcard *arabpay* */}
                  {(() => {
                    const pattern = '*arabpay*';
                    const active = isPoinActive(pattern);
                    const isLoading = activeSingleHost === pattern;
                    return (
                      <div className={`p-3 rounded-2xl border flex items-center justify-between gap-3 transition-all ${
                        active ? 'bg-emerald-50/40 border-emerald-200' : 'bg-slate-50 border-slate-200/80'
                      }`}>
                        <div className="flex items-start gap-2.5 min-w-0">
                          <Zap size={16} className={active ? 'text-amber-600 shrink-0 mt-0.5' : 'text-slate-400 shrink-0 mt-0.5'} />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-slate-800 font-mono text-xs">{pattern}</span>
                              <span className={`px-1.5 py-0.2 text-[9px] font-bold rounded-full ${
                                active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                              }`}>
                                {active ? 'Aktif' : 'Belum'}
                              </span>
                            </div>
                            <p className="text-[10.5px] text-slate-500 truncate">
                              Wildcard seluruh ekosistem transaksi dompet digital & QRIS Gateway
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleToggleSingleHost(pattern, active)}
                          disabled={isLoading || wgActionLoading || wgLoading}
                          className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer shrink-0 disabled:opacity-50 ${
                            active 
                              ? 'bg-white border border-rose-200 text-rose-700 hover:bg-rose-50' 
                              : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm'
                          }`}
                        >
                          {isLoading ? '...' : (active ? 'Cabut' : '+ Sinkron')}
                        </button>
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Optional Custom Host */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Tambah Host / IP Kustom (Opsional):
                </label>
                <input
                  type="text"
                  placeholder="Contoh: api.tripay.co.id atau 103.x.x.x"
                  value={customHost}
                  onChange={(e) => setCustomHost(e.target.value)}
                  disabled={wgActionLoading}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:bg-white focus:border-indigo-500 focus:outline-none transition-all"
                />
              </div>

              {/* Info Note */}
              <div className="p-3 bg-blue-50/70 border border-blue-100 rounded-2xl flex items-start gap-2.5">
                <AlertCircle size={15} className="text-blue-600 shrink-0 mt-0.5" />
                <div className="text-[11px] text-blue-800 leading-relaxed">
                  <p className="font-bold mb-0.5">Cara Kerja Walled Garden Hotspot:</p>
                  <p className="text-blue-700 text-[10.5px]">
                    Setelah rule ini dipasang, setiap HP/Laptop yang terhubung ke sinyal WiFi Hotspot dapat langsung membuka website <strong>arbill.arabpay.my.id</strong> dan menggunakan <strong>ArabPay E-Wallet</strong> untuk beli voucher mandiri secara lancar tanpa dicegat/diblokir oleh login page MikroTik.
                  </p>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="p-5 border-t border-slate-100 flex items-center justify-between bg-slate-50/50 shrink-0">
              {wgStatus?.is_configured ? (
                <button
                  type="button"
                  onClick={handleRemoveWalledGarden}
                  disabled={wgActionLoading || wgLoading}
                  className="px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-40 transition-all"
                >
                  <Trash2 size={13} />
                  <span>Cabut Bypass</span>
                </button>
              ) : <div />}

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowWalledGardenModal(false)}
                  disabled={wgActionLoading}
                  className="px-4 py-2.5 bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 font-bold text-xs rounded-xl transition-all cursor-pointer disabled:opacity-40"
                >
                  Tutup
                </button>

                <button
                  type="button"
                  onClick={handleSetupWalledGarden}
                  disabled={!wgRouterId || wgActionLoading || wgLoading}
                  className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-extrabold text-xs rounded-xl shadow-lg shadow-indigo-200 flex items-center gap-2 transition-all cursor-pointer"
                >
                  <ShieldCheck size={15} className={wgActionLoading ? 'animate-spin' : ''} />
                  <span>
                    {wgActionLoading 
                      ? 'Sedang Memasang...' 
                      : (wgStatus?.is_configured ? '⚡ Perbarui Rule Bypass' : '⚡ Pasang Walled Garden ke MikroTik')
                    }
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL POPUP: UPLOAD & AKTIFKAN PORTAL HOTSPOT MIKROTIK */}
      {showDeployPortalModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl w-full max-w-lg shadow-2xl border border-slate-100 overflow-hidden">
            <div className="p-5 bg-sky-50/80 border-b border-sky-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-sky-100 text-sky-700 rounded-xl">
                  <Server size={18} />
                </div>
                <div>
                  <h3 className="font-extrabold text-sm text-slate-800">Upload &amp; Aktifkan Portal Hotspot</h3>
                  <p className="text-[11px] text-slate-500">Kirim template login + setting.js otomatis ke MikroTik</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !deployLoading && setShowDeployPortalModal(false)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold px-2 cursor-pointer"
              >
                ×
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Pilih Router MikroTik Tujuan:</label>
                <select
                  value={deployRouterId}
                  onChange={(e) => { setDeployRouterId(e.target.value); setDeployResult(null); }}
                  disabled={deployLoading}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-sky-500"
                >
                  {routers.map((r) => (
                    <option key={r.id} value={r.id}>{r.name} ({r.ip_address})</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Folder Tujuan di MikroTik (Opsional):</label>
                <input
                  type="text"
                  value={deployTargetDir}
                  onChange={(e) => setDeployTargetDir(e.target.value)}
                  disabled={deployLoading}
                  placeholder="Otomatis: hotspot-arbill atau flash/hotspot-arbill"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-slate-800 outline-none focus:border-sky-500"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  Kosongkan agar Arbill otomatis mendeteksi penyimpanan <code className="bg-slate-100 px-1 rounded">flash/</code> di MikroTik.
                </p>
              </div>

              <label className="flex items-center gap-2.5 p-3 rounded-xl bg-emerald-50 border border-emerald-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={deployActivateProfile}
                  onChange={(e) => setDeployActivateProfile(e.target.checked)}
                  disabled={deployLoading}
                  className="rounded border-emerald-300 text-emerald-600"
                />
                <span className="text-xs font-bold text-emerald-900">
                  Langsung aktifkan sebagai Portal Hotspot utama (ubah html-directory)
                </span>
              </label>

              {deployResult && (
                <div className={`p-3.5 rounded-xl border text-xs space-y-1.5 ${deployResult.success ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'}`}>
                  <p className="font-bold">{deployResult.message}</p>
                  {deployResult.directory && (
                    <p className="text-[11px] font-mono">Folder: {deployResult.directory} ({deployResult.uploaded_count}/{deployResult.total_files} file)</p>
                  )}
                  {Array.isArray(deployResult.failed_files) && deployResult.failed_files.length > 0 && (
                    <p className="text-[11px] text-rose-700">
                      Gagal ({deployResult.failed_files.length}): {deployResult.failed_files.map((f: any) => f.file).join(', ')}
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="px-5 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowDeployPortalModal(false)}
                disabled={deployLoading}
                className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs rounded-xl border border-slate-200 cursor-pointer"
              >
                Tutup
              </button>
              <button
                type="button"
                disabled={!deployRouterId || deployLoading}
                onClick={async () => {
                  if (!deployRouterId) return;
                  setDeployLoading(true);
                  setDeployResult(null);
                  try {
                    const apiUrl = getApiUrl();
                    const res = await fetch(`${apiUrl}/api/routers/${deployRouterId}/deploy-hotspot-portal`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        target_dir: deployTargetDir.trim() || undefined,
                        activate_profile: deployActivateProfile
                      })
                    });
                    const data = await res.json();
                    setDeployResult(data);
                  } catch (err: any) {
                    setDeployResult({ success: false, message: `Gagal: ${err?.message || 'Network error'}` });
                  } finally {
                    setDeployLoading(false);
                  }
                }}
                className="px-5 py-2 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white font-extrabold text-xs rounded-xl shadow-md shadow-sky-200 cursor-pointer flex items-center gap-1.5"
              >
                <RefreshCw size={13} className={deployLoading ? 'animate-spin' : ''} />
                <span>{deployLoading ? 'Mengupload ke MikroTik...' : '🚀 Upload & Aktifkan Sekarang'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL POPUP: VOUCHER TEMPLATE EDITOR (GAYA MIKHMON) */}
      <VoucherTemplateEditorModal
        isOpen={showTemplateEditorModal}
        onClose={() => setShowTemplateEditorModal(false)}
        hotspotName={profile.companyName || 'AR-NET HOTSPOT'}
        dnsName={printDnsOrIp || 'ar.net'}
        sampleVouchers={printVouchersList.slice(0, 6)}
        onApplyTemplate={handleApplyTemplate}
      />
    </div>
  );
}

