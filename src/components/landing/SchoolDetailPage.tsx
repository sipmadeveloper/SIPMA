import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  MapPin,
  Phone,
  Mail,
  MessageCircle,
  UserCheck,
  Calendar,
  Clock,
  ExternalLink,
  Copy,
  Check,
  Users,
  Compass,
  Bell,
} from 'lucide-react';
import { School, Announcement, SystemSettings, Application } from '../../types/sipma';
import { normalizeImageUrl, handleImageError } from '../../utils/imageUrl';
import { normalizeIndonesianPhone } from '../../utils/phone';
import { SchoolMiniLocationMap } from '../map/SchoolMiniLocationMap';
import { MadrasahGeometricOrnament } from '../common/MadrasahAccent';

interface Props {
  school: School;
  applications?: Application[];
  announcements: Announcement[];
  settings?: SystemSettings | null;
  onBack: () => void;
  onNavigateToLogin: () => void;
  onNavigateToRegister: () => void;
}

export const SchoolDetailPage: React.FC<Props> = ({
  school,
  applications = [],
  announcements,
  settings,
  onBack,
  onNavigateToLogin,
  onNavigateToRegister,
}) => {
  const [copiedPhone, setCopiedPhone] = useState<boolean>(false);
  const [copiedEmail, setCopiedEmail] = useState<boolean>(false);

  const appName = settings?.app_name || 'SIPMA';
  const appTagline = settings?.app_tagline || 'Sistem Penerimaan Murid Madrasah';
  const appLogo = settings?.app_logo;
  const academicYearText =
    settings?.academic_year_label ||
    (settings?.application_year ? `${settings.application_year}/${parseInt(settings.application_year, 10) + 1}` : '2027/2028');

  const normalizedPhone = normalizeIndonesianPhone(school.contact_phone);
  const whatsappNumber = normalizedPhone.startsWith('0') ? `62${normalizedPhone.slice(1)}` : normalizedPhone;
  const hasPhone = Boolean(normalizedPhone && normalizedPhone.length >= 8);
  const hasEmail = Boolean(school.contact_email && school.contact_email.includes('@'));

  const whatsappMessage = encodeURIComponent(
    `Assalamu'alaikum Admin/Panitia PPDB ${school.school_name}, saya ingin menanyakan informasi pendaftaran peserta didik baru Tahun Ajaran ${academicYearText}.`
  );
  const whatsappUrl = hasPhone ? `https://wa.me/${whatsappNumber}?text=${whatsappMessage}` : '';
  const telUrl = hasPhone ? `tel:${normalizedPhone}` : '';
  const mailtoUrl = hasEmail ? `mailto:${school.contact_email}?subject=${encodeURIComponent(`Informasi PPDB ${school.school_name}`)}` : '';

  const totalQuota =
    (Number(school.quota_zonasi) || 0) +
    (Number(school.quota_afirmasi) || 0) +
    (Number(school.quota_prestasi) || 0) +
    (Number(school.quota_mutasi) || 0);

  const acceptedApps = applications.filter(
    (a) => a.school_id === school.school_id && (a.selection_status === 'lulus' || a.final_status === 'lulus')
  );
  const acceptedZonasi = acceptedApps.filter((a) => a.pathway === 'zonasi').length;
  const acceptedAfirmasi = acceptedApps.filter((a) => a.pathway === 'afirmasi').length;
  const acceptedPrestasi = acceptedApps.filter((a) => a.pathway === 'prestasi').length;
  const acceptedMutasi = acceptedApps.filter((a) => a.pathway === 'mutasi').length;
  const totalAccepted = acceptedApps.length;
  const remainingTotal = Math.max(0, totalQuota - totalAccepted);

  const radiusKm = Number(school.zoning_radius_km || school.radius_zonasi_km || 1) || 1;
  const hasValidCoords =
    Number.isFinite(Number(school.latitude)) &&
    Number.isFinite(Number(school.longitude)) &&
    (Number(school.latitude) !== 0 || Number(school.longitude) !== 0);

  const fullAddressParts = [
    school.address,
    school.village ? `Kel./Desa ${school.village}` : '',
    school.district ? `Kec. ${school.district}` : '',
    school.city,
    school.province,
  ].filter(Boolean);
  const fullAddress = fullAddressParts.length > 0 ? fullAddressParts.join(', ') : '-';

  const schoolAnnouncements = announcements.filter(
    (a) => a.is_published && (!a.school_id || a.school_id === school.school_id)
  );

  const handleCopy = (val: string, type: 'phone' | 'email') => {
    if (!val) return;
    navigator.clipboard?.writeText(val).catch(() => {});
    if (type === 'phone') {
      setCopiedPhone(true);
      setTimeout(() => setCopiedPhone(false), 2000);
    } else {
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 2000);
    }
  };

  const quotaRows = [
    {
      label: 'Jalur Zonasi',
      desc: 'Prioritas jarak domisili terdekat dalam radius',
      quota: Number(school.quota_zonasi) || 0,
      accepted: acceptedZonasi,
      remaining: Math.max(0, (Number(school.quota_zonasi) || 0) - acceptedZonasi),
      pct: school.quota_percentage_zonasi,
    },
    {
      label: 'Jalur Afirmasi',
      desc: 'Keluarga prasejahtera & penyandang disabilitas',
      quota: Number(school.quota_afirmasi) || 0,
      accepted: acceptedAfirmasi,
      remaining: Math.max(0, (Number(school.quota_afirmasi) || 0) - acceptedAfirmasi),
      pct: school.quota_percentage_afirmasi,
    },
    {
      label: 'Jalur Prestasi',
      desc: 'Akademik, non-akademik & Tahfidz Al-Qur\'an',
      quota: Number(school.quota_prestasi) || 0,
      accepted: acceptedPrestasi,
      remaining: Math.max(0, (Number(school.quota_prestasi) || 0) - acceptedPrestasi),
      pct: school.quota_percentage_prestasi,
    },
    {
      label: 'Jalur Mutasi Orang Tua',
      desc: 'Perpindahan tugas orang tua & putra-putri guru',
      quota: Number(school.quota_mutasi) || 0,
      accepted: acceptedMutasi,
      remaining: Math.max(0, (Number(school.quota_mutasi) || 0) - acceptedMutasi),
      pct: school.quota_percentage_mutasi,
    },
  ];

  return (
    <div className="min-h-screen bg-white dark:bg-[#0b1220] text-slate-900 dark:text-white flex flex-col w-full overflow-x-clip pt-[69px]">
      {/* Top Bar with Bounded Emerald-Gold Institutional Accent (Fixed while scrolling) */}
      <header className="fixed top-0 inset-x-0 z-40 bg-white/98 dark:bg-[#0e1726]/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-800 shadow-xs">
        <div className="h-1 bg-gradient-to-r from-[#053b2e] via-[#065f46] to-amber-500" />
        <div className="w-full px-4 sm:px-6 md:px-8 lg:px-10 xl:px-12 h-16 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 bg-slate-50 dark:bg-[#162338] hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#065f46] dark:text-emerald-400" />
              <span>Kembali</span>
            </button>

            <div className="hidden sm:flex items-center gap-2 min-w-0">
              {appLogo ? (
                <img
                  src={normalizeImageUrl(appLogo)}
                  alt={appName}
                  className="w-7 h-7 object-contain rounded-md border border-slate-200 bg-white p-0.5 shrink-0"
                  referrerPolicy="no-referrer"
                  onError={(e) => handleImageError(e)}
                />
              ) : (
                <div className="w-7 h-7 rounded-md bg-[#053b2e] text-white flex items-center justify-center font-bold text-xs shrink-0">
                  {appName.charAt(0) || 'S'}
                </div>
              )}
              <span className="font-display font-bold text-sm text-slate-900 dark:text-white truncate">
                {appName} · Profil Madrasah
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onNavigateToLogin}
              className="px-3.5 py-2 text-slate-800 dark:text-white hover:text-[#053b2e] dark:hover:text-white font-semibold text-xs rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Masuk
            </button>
            <button
              type="button"
              onClick={onNavigateToRegister}
              className="px-4 py-2 bg-[#065f46] hover:bg-[#054634] text-white font-semibold text-xs rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Daftar Sekarang
            </button>
          </div>
        </div>
      </header>

      {/* Institutional School Banner Header (Bounded Accent Surface) */}
      <section className="relative bg-[#053b2e] text-white border-b border-emerald-950 overflow-hidden">
        <MadrasahGeometricOrnament
          className="hidden sm:block absolute -right-12 -top-10 w-72 h-72 opacity-50"
          position="right"
        />
        <div className="relative w-full px-4 sm:px-6 md:px-8 lg:px-10 xl:px-12 py-10 sm:py-12">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex items-start gap-4 sm:gap-5 min-w-0">
              {school.logo_url ? (
                <img
                  src={normalizeImageUrl(school.logo_url)}
                  alt={school.school_name}
                  className="w-16 h-16 sm:w-20 sm:h-20 object-contain rounded-xl border border-amber-300/40 bg-white p-1.5 shrink-0"
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    (e.target as HTMLElement).style.display = 'none';
                  }}
                />
              ) : (
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-[#065f46] border border-amber-300/40 text-amber-300 flex items-center justify-center font-display font-bold text-xl shrink-0">
                  {school.level || 'M'}
                </div>
              )}

              <div className="space-y-2 min-w-0">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono text-amber-300 tabular-nums">
                  <span>Jenjang {school.level}</span>
                  <span className="text-white/35" aria-hidden="true">·</span>
                  <span>NSM {school.nsm || '-'}</span>
                  <span className="text-white/35" aria-hidden="true">·</span>
                  <span>NPSN {school.npsn || '-'}</span>
                  {school.school_code && (
                    <>
                      <span className="text-white/35" aria-hidden="true">·</span>
                      <span>Kode {school.school_code}</span>
                    </>
                  )}
                </div>

                <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-white leading-tight">
                  {school.school_name}
                </h1>

                <p className="text-xs sm:text-sm text-emerald-100 flex items-start gap-2 max-w-3xl leading-relaxed">
                  <MapPin className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                  <span>{fullAddress}</span>
                </p>
              </div>
            </div>

            {/* Direct Contact & Registration Actions */}
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {hasPhone && (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs sm:text-sm rounded-lg transition-colors whitespace-nowrap"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Hubungi via WhatsApp</span>
                </a>
              )}

              {hasPhone && (
                <a
                  href={telUrl}
                  className="inline-flex items-center gap-2 px-4 py-2.5 bg-white/10 hover:bg-white/20 text-white border border-white/20 font-semibold text-xs sm:text-sm rounded-lg transition-colors whitespace-nowrap"
                >
                  <Phone className="w-4 h-4 text-amber-300" />
                  <span>Telepon ({normalizedPhone})</span>
                </a>
              )}

              <button
                type="button"
                onClick={onNavigateToRegister}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#065f46] hover:bg-[#044e3a] text-white border border-emerald-400/30 font-semibold text-xs sm:text-sm rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Daftar ke Madrasah Ini</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
        <div className="h-1 bg-gradient-to-r from-amber-400/90 via-emerald-500/60 to-transparent" />
      </section>

      {/* Main Content Body (Clean White / Deep Navy Background) */}
      <main className="flex-1 bg-white dark:bg-[#0b1220] py-10 sm:py-12">
        <div className="w-full px-4 sm:px-6 md:px-8 lg:px-10 xl:px-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left 7 Columns: Official Identity, Quotas, Re-registration Schedule, Announcements */}
          <div className="lg:col-span-7 space-y-8">
            {/* 1. Identitas Satuan Pendidikan */}
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111c2d] overflow-hidden">
              <div className="h-1 bg-gradient-to-r from-[#065f46] to-amber-500" />
              <div className="p-6 space-y-5">
                <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5">
                  <div>
                    <div className="flex items-center gap-1.5 mb-1">
                      <span className="w-6 h-0.5 rounded-full bg-[#065f46] dark:bg-emerald-500" />
                      <span className="w-2 h-0.5 rounded-full bg-amber-500" />
                    </div>
                    <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">
                      Identitas Lengkap Madrasah
                    </h2>
                  </div>
                  <span className="text-xs font-semibold text-[#065f46] dark:text-emerald-400">
                    {school.status === 'active' ? 'Aktif Menyelenggarakan PPDB' : 'Nonaktif'}
                  </span>
                </div>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4 text-xs sm:text-sm">
                  <div>
                    <dt className="text-xs text-slate-500 dark:text-white font-medium">Nama Satuan Pendidikan</dt>
                    <dd className="font-semibold text-slate-950 dark:text-white mt-0.5">{school.school_name}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500 dark:text-white font-medium">Jenjang Pendidikan</dt>
                    <dd className="font-semibold text-slate-950 dark:text-white mt-0.5">{school.level || '-'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500 dark:text-white font-medium">Nomor Statistik Madrasah (NSM)</dt>
                    <dd className="font-mono font-semibold text-slate-950 dark:text-white mt-0.5 tabular-nums">{school.nsm || '-'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500 dark:text-white font-medium">NPSN</dt>
                    <dd className="font-mono font-semibold text-slate-950 dark:text-white mt-0.5 tabular-nums">{school.npsn || '-'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500 dark:text-white font-medium">Kepala Madrasah</dt>
                    <dd className="font-semibold text-slate-950 dark:text-white mt-0.5 flex items-center gap-1.5">
                      <UserCheck className="w-3.5 h-3.5 text-[#065f46] dark:text-emerald-400 shrink-0" />
                      <span>{school.principal_name || 'Belum dicantumkan'}</span>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500 dark:text-white font-medium">NIP Kepala Madrasah</dt>
                    <dd className="font-mono text-slate-800 dark:text-white mt-0.5 tabular-nums">{school.headmaster_nip || '-'}</dd>
                  </div>
                  <div className="sm:col-span-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <dt className="text-xs text-slate-500 dark:text-white font-medium">Alamat Lengkap</dt>
                    <dd className="text-slate-800 dark:text-white mt-0.5 leading-relaxed">{fullAddress}</dd>
                  </div>
                </dl>
              </div>
            </section>

            {/* 2. Daya Tampung & Kuota Jalur Pendaftaran */}
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111c2d] overflow-hidden">
              <div className="p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3.5">
                  <div>
                    <div className="flex items-center gap-1.5 mb-1">
                      <span className="w-6 h-0.5 rounded-full bg-[#065f46] dark:bg-emerald-500" />
                      <span className="w-2 h-0.5 rounded-full bg-amber-500" />
                    </div>
                    <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">
                      Daya Tampung &amp; Rincian Kuota Jalur
                    </h2>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs font-bold tabular-nums">
                    <span className="inline-flex items-center gap-1.5 text-slate-800 dark:text-white">
                      <Users className="w-4 h-4 text-[#065f46] dark:text-emerald-400" />
                      Daya Tampung: {totalQuota} Murid
                    </span>
                    <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">|</span>
                    <span className="text-slate-600 dark:text-white font-semibold">
                      Diterima: {totalAccepted}
                    </span>
                    <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">|</span>
                    <span className={totalQuota > 0 && remainingTotal === 0 ? 'text-rose-700 dark:text-rose-400' : 'text-[#065f46] dark:text-emerald-400'}>
                      Kuota Kosong: {remainingTotal} Kursi
                    </span>
                  </div>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                  {quotaRows.map((row) => (
                    <div key={row.label} className="px-4 py-3.5 flex items-center justify-between gap-4 bg-white dark:bg-[#0e1726]">
                      <div className="min-w-0">
                        <div className="font-semibold text-xs sm:text-sm text-slate-950 dark:text-white">{row.label}</div>
                        <div className="text-xs text-slate-500 dark:text-white mt-0.5">{row.desc}</div>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <div className="font-display font-bold text-sm text-[#065f46] dark:text-emerald-400">
                          Sisa {row.remaining} <span className="font-normal text-xs text-slate-500 dark:text-white">/ {row.quota} Kursi</span>
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-white">
                          {row.accepted} diterima
                          {row.pct
                            ? ` · ${row.pct}%`
                            : totalQuota > 0
                            ? ` · ${Math.round((row.quota / totalQuota) * 100)}%`
                            : ''}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="p-3.5 rounded-lg bg-[#FAFBF9] dark:bg-[#0e1726] border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs tabular-nums">
                  <span className="text-slate-600 dark:text-white font-medium flex items-center gap-1.5">
                    <Compass className="w-4 h-4 text-[#065f46] dark:text-emerald-400" />
                    <span>Radius Zonasi Ditetapkan Madrasah</span>
                  </span>
                  <span className="font-mono font-bold text-slate-950 dark:text-white">{radiusKm} km</span>
                </div>
              </div>
            </section>

            {/* 3. Jadwal & Ketentuan Daftar Ulang */}
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#FAFBF9] dark:bg-[#111c2d] p-6 space-y-4">
              <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
                <div className="flex items-center gap-1.5 mb-1">
                  <span className="w-6 h-0.5 rounded-full bg-[#065f46] dark:bg-emerald-500" />
                  <span className="w-2 h-0.5 rounded-full bg-amber-500" />
                </div>
                <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">
                  Informasi Daftar Ulang &amp; Penerimaan
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs sm:text-sm">
                <div className="flex items-start gap-2.5">
                  <Calendar className="w-4 h-4 text-[#065f46] dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs text-slate-500 dark:text-white font-medium">Jadwal Daftar Ulang</div>
                    <div className="font-semibold text-slate-950 dark:text-white mt-0.5">
                      {school.reregistration_start_date
                        ? `${school.reregistration_start_date}${school.reregistration_end_date ? ` s.d. ${school.reregistration_end_date}` : ''}`
                        : `Mengikuti pengumuman resmi TA ${academicYearText}`}
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <Clock className="w-4 h-4 text-[#065f46] dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs text-slate-500 dark:text-white font-medium">Jam Layanan Panitia</div>
                    <div className="font-semibold text-slate-950 dark:text-white mt-0.5">
                      {school.reregistration_time || '08.00 – 14.00 WIB (Hari Kerja)'}
                    </div>
                  </div>
                </div>

                <div className="sm:col-span-2 flex items-start gap-2.5">
                  <Building2 className="w-4 h-4 text-[#065f46] dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs text-slate-500 dark:text-white font-medium">Lokasi Layanan / Sekretariat PPDB</div>
                    <div className="font-semibold text-slate-950 dark:text-white mt-0.5">
                      {school.reregistration_location || `Sekretariat PPDB ${school.school_name}`}
                    </div>
                    {school.reregistration_notes && (
                      <p className="text-xs text-slate-600 dark:text-white mt-1.5 leading-relaxed">
                        {school.reregistration_notes}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </section>

            {/* 4. Pengumuman Terkait Madrasah */}
            {schoolAnnouncements.length > 0 && (
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111c2d] p-6 space-y-4">
                <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                  <Bell className="w-4 h-4 text-[#065f46] dark:text-emerald-400" />
                  <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
                    Pengumuman Terkait
                  </h2>
                </div>
                <div className="space-y-3">
                  {schoolAnnouncements.slice(0, 3).map((anc) => (
                    <div key={anc.announcement_id} className="p-4 rounded-lg bg-[#FAFBF9] dark:bg-[#0e1726] border border-slate-200 dark:border-slate-800 space-y-1">
                      <div className="text-[11px] font-mono text-slate-500 dark:text-white tabular-nums">{anc.date}</div>
                      <h3 className="font-semibold text-sm text-slate-950 dark:text-white">{anc.title}</h3>
                      <p className="text-xs text-slate-700 dark:text-white leading-relaxed">{anc.content}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>

          {/* Right 5 Columns: Direct Contact Box + Location Map */}
          <div className="lg:col-span-5 space-y-6 lg:sticky lg:top-24">
            {/* Direct Contact Panel */}
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111c2d] overflow-hidden">
              <div className="h-1 bg-gradient-to-r from-[#053b2e] via-[#065f46] to-amber-500" />
              <div className="p-6 space-y-5">
                <div>
                  <div className="text-xs font-semibold text-amber-700 dark:text-amber-300">Layanan Informasi &amp; Konsultasi</div>
                  <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white mt-0.5">
                    Kontak Resmi Madrasah
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-white mt-1 leading-relaxed">
                    Hubungi panitia atau tata usaha {school.school_name} secara langsung melalui nomor kontak maupun email resmi di bawah ini.
                  </p>
                </div>

                {/* Phone / WhatsApp Details */}
                <div className="space-y-3">
                  <div className="p-3.5 rounded-lg bg-[#FAFBF9] dark:bg-[#0e1726] border border-slate-200 dark:border-slate-800 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-500 dark:text-white">Nomor Telepon / WhatsApp</span>
                      {hasPhone && (
                        <button
                          type="button"
                          onClick={() => handleCopy(normalizedPhone, 'phone')}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#065f46] dark:text-emerald-400 hover:text-[#053b2e] dark:hover:text-emerald-300 cursor-pointer"
                        >
                          {copiedPhone ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedPhone ? 'Tersalin' : 'Salin Nomor'}</span>
                        </button>
                      )}
                    </div>

                    <div className="font-mono text-base font-bold text-slate-950 dark:text-white tabular-nums">
                      {hasPhone ? normalizedPhone : 'Nomor kontak belum dicantumkan'}
                    </div>

                    {hasPhone ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                        <a
                          href={whatsappUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 bg-[#065f46] hover:bg-[#054634] text-white rounded-lg text-xs font-semibold transition-colors whitespace-nowrap"
                        >
                          <MessageCircle className="w-3.5 h-3.5 text-amber-300" />
                          <span>Chat WhatsApp</span>
                        </a>
                        <a
                          href={telUrl}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 bg-white dark:bg-[#162338] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap"
                        >
                          <Phone className="w-3.5 h-3.5 text-[#065f46] dark:text-emerald-400" />
                          <span>Panggil Telepon</span>
                        </a>
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-500 dark:text-white">
                        Admin madrasah belum mengisi nomor telepon/WhatsApp pada profil madrasah.
                      </p>
                    )}
                  </div>

                  {/* Email Details */}
                  <div className="p-3.5 rounded-lg bg-[#FAFBF9] dark:bg-[#0e1726] border border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-500 dark:text-white">Email Resmi Madrasah</span>
                      {hasEmail && (
                        <button
                          type="button"
                          onClick={() => handleCopy(school.contact_email || '', 'email')}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#065f46] dark:text-emerald-400 hover:text-[#053b2e] dark:hover:text-emerald-300 cursor-pointer"
                        >
                          {copiedEmail ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedEmail ? 'Tersalin' : 'Salin Email'}</span>
                        </button>
                      )}
                    </div>
                    <div className="font-mono text-xs sm:text-sm font-semibold text-slate-900 dark:text-white break-all">
                      {hasEmail ? school.contact_email : 'Email belum dicantumkan'}
                    </div>
                    {hasEmail && (
                      <a
                        href={mailtoUrl}
                        className="mt-1 inline-flex items-center justify-center gap-1.5 w-full px-3.5 py-2 bg-white dark:bg-[#162338] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-semibold transition-colors"
                      >
                        <Mail className="w-3.5 h-3.5 text-[#065f46] dark:text-emerald-400" />
                        <span>Kirim Pesan Email</span>
                      </a>
                    )}
                  </div>
                </div>
              </div>
            </section>

            {/* Interactive Location Map & Zoning Radius */}
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111c2d] p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
                    Peta Lokasi &amp; Radius Zonasi
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-white mt-0.5">
                    Titik koordinat resmi madrasah beserta cakupan zona {radiusKm} km.
                  </p>
                </div>
              </div>

              <SchoolMiniLocationMap school={school} heightClass="h-64" />

              {hasValidCoords && (
                <a
                  href={`https://www.google.com/maps?q=${school.latitude},${school.longitude}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 w-full px-4 py-2.5 bg-slate-100 dark:bg-[#162338] hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs font-semibold transition-colors"
                >
                  <span>Buka Lokasi di Google Maps</span>
                  <ExternalLink className="w-3.5 h-3.5 text-[#065f46] dark:text-emerald-400" />
                </a>
              )}
            </section>
          </div>
        </div>
      </main>

      {/* Solid Authoritative Institutional Footer */}
      <footer className="relative overflow-hidden bg-[#053b2e] border-t border-emerald-950 text-white py-8 mt-auto">
        <MadrasahGeometricOrnament
          className="hidden sm:block absolute -right-10 -bottom-16 w-48 h-48 opacity-25"
          position="right"
        />
        <div className="relative w-full px-4 sm:px-6 md:px-8 lg:px-10 xl:px-12 flex flex-col md:flex-row items-center justify-between gap-5 text-xs">
          <div className="flex items-center gap-3">
            {appLogo ? (
              <img
                src={normalizeImageUrl(appLogo)}
                alt={appName}
                className="w-8 h-8 object-contain rounded-lg border border-white/20 bg-white p-0.5 shrink-0"
                referrerPolicy="no-referrer"
                onError={(e) => handleImageError(e)}
              />
            ) : (
              <div className="w-8 h-8 rounded-lg bg-white/10 border border-white/20 text-white flex items-center justify-center font-bold">
                {appName.charAt(0) || 'S'}
              </div>
            )}
            <div>
              <div className="font-semibold text-white text-sm">{appName} · {appTagline}</div>
              <div className="text-xs text-amber-300 mt-0.5">
                Madrasah Mandiri Berprestasi
              </div>
            </div>
          </div>

          <div className="text-center md:text-right text-xs text-emerald-100">
            &copy; 2027 {appName}. Seluruh hak cipta dilindungi.
          </div>
        </div>
      </footer>
    </div>
  );
};
