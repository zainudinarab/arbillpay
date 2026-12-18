import React, { useState, useEffect } from 'react';
import { getApiUrl } from '../config/api';
import HeaderBar from './HeaderBar';
import { BusinessProfile } from '../types';
import { Eye, Server, RefreshCw, CheckCircle2, AlertCircle, Smartphone, Monitor, Wifi, X } from 'lucide-react';

interface HotspotPortalPageProps {
  profile: BusinessProfile;
  t: any;
  onLogout?: () => void;
}

interface PortalTemplateItem {
  id: string;
  folder: string;
  name: string;
  badge: string;
  description: string;
  previewPage: string;
  themeHint?: string;
  features: string[];
}

const PORTAL_TEMPLATES: PortalTemplateItem[] = [
  {
    id: 'arbill1',
    folder: 'arbill1',
    name: 'Portal Arbill v1 — Cyber Dark',
    badge: 'Reguler (Default)',
    description: 'Tampilan gelap modern bergaya cyber dengan aksen biru-indigo, cocok untuk hotspot malam & gaming.',
    previewPage: 'login.html',
    features: ['3 Tab Login (Voucher / Member / Lintas Server)', 'Daftar Voucher Live (vocher.html) & Status', 'Jadwal Sholat, QR Scanner & Theme Switcher']
  },
  {
    id: 'arbill2',
    folder: 'arbill2',
    name: 'Portal Arbill v2 — Minimalist Light',
    badge: 'Terang Minimalis',
    description: 'Tema terang bersih bergaya minimalis modern (putih & biru), nyaman dibaca di luar ruangan / siang hari.',
    previewPage: 'login.html',
    features: ['Desain Terang Bersih & Kontras Tinggi', 'Fungsi Lengkap Voucher, Member & Lintas Server', 'Daftar Voucher Live, QR Scanner & Jadwal Sholat']
  },
  {
    id: 'arbill3',
    folder: 'arbill3',
    name: 'Portal Arbill v3 — Pro Gold Luxury',
    badge: 'Pro Elegan',
    description: 'Nuansa hitam obsidian & emas mewah bergaya VIP untuk cafe, hotel, pondok, atau area premium.',
    previewPage: 'login.html',
    features: ['Aksen Emas Eksklusif & Elegan', 'Fungsi Lengkap Voucher, Member & Lintas Server', 'Daftar Voucher Live, QR Scanner & Jadwal Sholat']
  },
  {
    id: 'arbill4',
    folder: 'arbill4',
    name: 'Portal Arbill v4 — Emerald Modern',
    badge: 'Modern Segar',
    description: 'Gradasi emerald & teal modern yang segar, ringan, dan profesional untuk RT/RW Net & perkantoran.',
    previewPage: 'login.html',
    features: ['Aksen Emerald & Teal Modern', 'Fungsi Lengkap Voucher, Member & Lintas Server', 'Daftar Voucher Live, QR Scanner & Jadwal Sholat']
  },
  {
    id: 'arbill5',
    folder: 'arbill5',
    name: 'Portal Arbill v5 — Split Modern SaaS',
    badge: 'Split Cerah + FAB',
    description: 'Layout 2 kolom terang bersih (Cloud Indigo SaaS) tanpa jadwal sholat: login 3 mode di kiri, voucher live di kanan, dan tombol Scan QR mengambang (FAB) di HP.',
    previewPage: 'login.html',
    features: ['Tema Terang Split 2 Kolom (Tanpa Jadwal Sholat)', '3 Mode Login (Voucher / Member / Lintas Server)', 'Tombol Scan QR Melayang (FAB) di HP & Etalase Voucher']
  }
];

export default function HotspotPortalPage({ profile, t, onLogout }: HotspotPortalPageProps) {
  const [routers, setRouters] = useState<{ id: string; name: string; ip_address: string }[]>([]);
  const [selectedTemplate, setSelectedTemplate] = useState<PortalTemplateItem>(PORTAL_TEMPLATES[0]);
  const [previewTemplate, setPreviewTemplate] = useState<PortalTemplateItem | null>(null);
  const [previewPageFile, setPreviewPageFile] = useState<string>('login.html');
  const [previewDevice, setPreviewDevice] = useState<'mobile' | 'desktop'>('mobile');

  const [deployModalTemplate, setDeployModalTemplate] = useState<PortalTemplateItem | null>(null);
  const [deployRouterId, setDeployRouterId] = useState<string>('');
  const [deployTargetDir, setDeployTargetDir] = useState<string>('');
  const [deployActivateProfile, setDeployActivateProfile] = useState<boolean>(true);
  const [deployLoading, setDeployLoading] = useState<boolean>(false);
  const [deployResult, setDeployResult] = useState<any>(null);

  useEffect(() => {
    const loadRouters = async () => {
      try {
        const apiUrl = getApiUrl();
        const res = await fetch(`${apiUrl}/api/routers`);
        const data = await res.json();
        if (data.success && Array.isArray(data.routers)) {
          setRouters(data.routers);
          if (data.routers.length > 0) {
            setDeployRouterId(data.routers[0].id);
          }
        }
      } catch (_) {}
    };
    loadRouters();
  }, []);

  const openDeployModal = (tpl: PortalTemplateItem) => {
    setSelectedTemplate(tpl);
    setDeployModalTemplate(tpl);
    setDeployResult(null);
    if (!deployRouterId && routers.length > 0) {
      setDeployRouterId(routers[0].id);
    }
  };

  const handleDeploy = async () => {
    if (!deployRouterId) return;
    setDeployLoading(true);
    setDeployResult(null);
    try {
      const apiUrl = getApiUrl();
      const res = await fetch(`${apiUrl}/api/routers/${deployRouterId}/deploy-hotspot-portal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          template_folder: deployModalTemplate?.folder || 'arbill1',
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
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <HeaderBar
        title="Portal Hotspot MikroTik"
        subtitle="Pilih template portal login hotspot, lihat preview, lalu upload & aktifkan langsung ke router MikroTik"
        profile={profile}
        t={t}
        onLogout={onLogout}
      />

      <main className="p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6">
        <div className="bg-sky-50 border border-sky-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="p-2.5 bg-sky-100 text-sky-700 rounded-xl shrink-0">
              <Wifi size={20} />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-sky-950">Deploy Portal Hotspot 1-Klik ke MikroTik</h2>
              <p className="text-xs text-sky-800/80 mt-0.5">
                Template dikirim langsung ke MikroTik melalui RouterOS API (<code className="bg-white/70 px-1 rounded">/tool/fetch</code>), lengkap dengan <code className="bg-white/70 px-1 rounded">setting.js</code> otomatis berisi <code className="bg-white/70 px-1 rounded">ROUTER_ID</code> dan URL billing Arbill.
              </p>
            </div>
          </div>
        </div>

        {/* Template Gallery */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {PORTAL_TEMPLATES.map((tpl) => (
            <div
              key={tpl.id}
              className={`bg-white rounded-3xl border shadow-xs overflow-hidden flex flex-col justify-between transition-all ${
                selectedTemplate.id === tpl.id ? 'border-sky-400 ring-2 ring-sky-100' : 'border-slate-200'
              }`}
            >
              {/* Mini Live Preview Header */}
              <div className="relative h-64 bg-slate-900 border-b border-slate-200 overflow-hidden group">
                <iframe
                  title={`Preview ${tpl.name}`}
                  src={`/hotspot-templates/${tpl.folder}/${tpl.previewPage}`}
                  className="w-[200%] h-[200%] origin-top-left scale-50 pointer-events-none border-0 bg-slate-950"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-transparent flex items-end justify-between p-4">
                  <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-sky-500 text-white shadow-sm">
                    {tpl.badge}
                  </span>
                  <button
                    type="button"
                    onClick={() => { setPreviewPageFile(tpl.previewPage); setPreviewTemplate(tpl); }}
                    className="px-3 py-1.5 rounded-xl bg-white/95 hover:bg-white text-slate-900 font-extrabold text-xs shadow-lg flex items-center gap-1.5 cursor-pointer"
                  >
                    <Eye size={14} />
                    <span>Preview Interaktif</span>
                  </button>
                </div>
              </div>

              {/* Card Body */}
              <div className="p-5 space-y-4 flex-1 flex flex-col justify-between">
                <div className="space-y-2">
                  <h3 className="text-base font-extrabold text-slate-900">{tpl.name}</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">{tpl.description}</p>
                  <ul className="space-y-1 pt-1">
                    {tpl.features.map((feat) => (
                      <li key={feat} className="text-[11px] font-semibold text-slate-700 flex items-center gap-1.5">
                        <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => { setPreviewPageFile(tpl.previewPage); setPreviewTemplate(tpl); }}
                    className="flex-1 py-2.5 px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Eye size={14} />
                    <span>Lihat Preview</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openDeployModal(tpl)}
                    className="flex-1 py-2.5 px-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-extrabold text-xs shadow-md shadow-sky-200 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Server size={14} />
                    <span>Upload ke MikroTik</span>
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </main>

      {/* Interactive Preview Modal */}
      {previewTemplate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl w-full max-w-4xl h-[88vh] shadow-2xl overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3">
              <div>
                <h3 className="font-extrabold text-sm">{previewTemplate.name}</h3>
                <p className="text-[11px] text-slate-400 font-mono">/hotspot-templates/{previewTemplate.folder}/{previewPageFile}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-xl bg-slate-800 p-1 text-xs">
                  {[
                    { file: 'login.html', label: 'Login' },
                    { file: 'vocher.html', label: 'Daftar Voucher' },
                    { file: 'status.html', label: 'Status' }
                  ].map((pg) => (
                    <button
                      key={pg.file}
                      type="button"
                      onClick={() => setPreviewPageFile(pg.file)}
                      className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                        previewPageFile === pg.file ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {pg.label}
                    </button>
                  ))}
                </div>
                <div className="inline-flex rounded-xl bg-slate-800 p-1">
                  <button
                    type="button"
                    onClick={() => setPreviewDevice('mobile')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer ${
                      previewDevice === 'mobile' ? 'bg-sky-500 text-white' : 'text-slate-300'
                    }`}
                  >
                    <Smartphone size={13} />
                    <span>HP</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewDevice('desktop')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer ${
                      previewDevice === 'desktop' ? 'bg-sky-500 text-white' : 'text-slate-300'
                    }`}
                  >
                    <Monitor size={13} />
                    <span>Desktop</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => openDeployModal(previewTemplate)}
                  className="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-extrabold text-xs cursor-pointer"
                >
                  Upload ke MikroTik
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTemplate(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="flex-1 bg-slate-200 flex items-center justify-center p-4 overflow-auto">
              <iframe
                title="Live Preview Portal"
                src={`/hotspot-templates/${previewTemplate.folder}/${previewPageFile}`}
                className={`bg-slate-950 shadow-2xl border-4 border-slate-800 transition-all ${
                  previewDevice === 'mobile' ? 'w-[380px] h-full rounded-[28px]' : 'w-full h-full rounded-2xl'
                }`}
              />
            </div>
          </div>
        </div>
      )}

      {/* Deploy Modal */}
      {deployModalTemplate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl w-full max-w-lg shadow-2xl border border-slate-100 overflow-hidden">
            <div className="p-5 bg-sky-50/80 border-b border-sky-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-sky-100 text-sky-700 rounded-xl">
                  <Server size={18} />
                </div>
                <div>
                  <h3 className="font-extrabold text-sm text-slate-800">Upload &amp; Aktifkan Portal Hotspot</h3>
                  <p className="text-[11px] text-slate-500">Template: {deployModalTemplate.name}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !deployLoading && setDeployModalTemplate(null)}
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
                  {routers.length === 0 && <option value="">-- Belum ada router terdaftar --</option>}
                  {routers.map((r) => (
                    <option key={r.id} value={r.id}>{r.name} ({r.ip_address})</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Folder Tujuan di MikroTik (Opsional):</label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {[
                    { label: 'Otomatis', val: '' },
                    { label: `disk1/${deployModalTemplate.folder}`, val: `disk1/${deployModalTemplate.folder}` },
                    { label: `flash/${deployModalTemplate.folder}`, val: `flash/${deployModalTemplate.folder}` },
                    { label: deployModalTemplate.folder, val: deployModalTemplate.folder }
                  ].map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      disabled={deployLoading}
                      onClick={() => setDeployTargetDir(opt.val)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border cursor-pointer transition-all ${
                        deployTargetDir === opt.val
                          ? 'bg-sky-600 text-white border-sky-600'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={deployTargetDir}
                  onChange={(e) => setDeployTargetDir(e.target.value)}
                  disabled={deployLoading}
                  placeholder={`Otomatis: disk1/${deployModalTemplate.folder} / flash/${deployModalTemplate.folder} / ${deployModalTemplate.folder}`}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-slate-800 outline-none focus:border-sky-500"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  Default otomatis mendeteksi <code className="bg-slate-100 px-1 rounded">disk1/</code> atau <code className="bg-slate-100 px-1 rounded">flash/</code> dan memakai nama folder template (<code className="bg-slate-100 px-1 rounded">{deployModalTemplate.folder}</code>).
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
                <div className={`p-3.5 rounded-xl border text-xs space-y-1.5 flex items-start gap-2 ${deployResult.success ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'}`}>
                  {deployResult.success ? <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" /> : <AlertCircle size={16} className="text-rose-600 shrink-0 mt-0.5" />}
                  <div className="space-y-1">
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
                </div>
              )}
            </div>

            <div className="px-5 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeployModalTemplate(null)}
                disabled={deployLoading}
                className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs rounded-xl border border-slate-200 cursor-pointer"
              >
                Tutup
              </button>
              <button
                type="button"
                disabled={!deployRouterId || deployLoading}
                onClick={handleDeploy}
                className="px-5 py-2 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white font-extrabold text-xs rounded-xl shadow-md shadow-sky-200 cursor-pointer flex items-center gap-1.5"
              >
                <RefreshCw size={13} className={deployLoading ? 'animate-spin' : ''} />
                <span>{deployLoading ? 'Mengupload ke MikroTik...' : 'Upload & Aktifkan Sekarang'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

