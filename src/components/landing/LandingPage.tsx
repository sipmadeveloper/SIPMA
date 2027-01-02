import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
  Search,
  Check,
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Building2,
  MapPin,
  Sun,
  Moon,
} from 'lucide-react';
import { School, Announcement, SystemSettings, Application } from '../../types/sipma';
import { normalizeImageUrl, handleImageError } from '../../utils/imageUrl';
import { SchoolMiniLocationMap } from '../map/SchoolMiniLocationMap';
import { isLandingSectionPath } from '../../utils/router';
import {
  MadrasahGeometricOrnament,
  MadrasahRuleDivider,
} from '../common/MadrasahAccent';
import { useTheme } from '../../context/ThemeContext';

const HERO_STUDENTS_IMAGE = '/assets/aistudio/file_0000000020ac8211a2bf5d294fa0f646_5be5acc6.png';

interface Props {
  schools: School[];
  applications?: Application[];
  announcements: Announcement[];
  settings?: SystemSettings | null;
  onNavigateToLogin: () => void;
  onNavigateToRegister: () => void;
  onCheckStatus: (query: string) => void;
  onSelectSchool: (school: School) => void;
}

export const LandingPage: React.FC<Props> = ({
  schools,
  applications = [],
  announcements,
  settings,
  onNavigateToLogin,
  onNavigateToRegister,
  onCheckStatus,
  onSelectSchool,
}) => {
  const { isDark, toggleTheme } = useTheme();
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [faqOpen, setFaqOpen] = useState<number | null>(0);
  const [heroImgFailed, setHeroImgFailed] = useState<boolean>(false);
  const schoolsSliderRef = useRef<HTMLDivElement | null>(null);
  const [canSlidePrev, setCanSlidePrev] = useState<boolean>(false);
  const [canSlideNext, setCanSlideNext] = useState<boolean>(false);

  const updateSchoolSliderButtons = useCallback(() => {
    const el = schoolsSliderRef.current;
    if (!el) return;
    setCanSlidePrev(el.scrollLeft > 4);
    setCanSlideNext(el.scrollLeft < el.scrollWidth - el.clientWidth - 4);
  }, []);

  useEffect(() => {
    updateSchoolSliderButtons();
    window.addEventListener('resize', updateSchoolSliderButtons);
    return () => window.removeEventListener('resize', updateSchoolSliderButtons);
  }, [schools.length, updateSchoolSliderButtons]);

  const slideSchools = useCallback((direction: 'prev' | 'next') => {
    const el = schoolsSliderRef.current;
    if (!el) return;
    const step = Math.max(300, Math.round(el.clientWidth * 0.82));
    el.scrollBy({
      left: direction === 'next' ? step : -step,
      behavior: 'smooth',
    });
  }, []);

  const acceptedCountBySchool = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const app of applications) {
      if (!app?.school_id) continue;
      if (app.selection_status === 'lulus' || app.final_status === 'lulus') {
        counts[app.school_id] = (counts[app.school_id] || 0) + 1;
      }
    }
    return counts;
  }, [applications]);

  const totalQuotaAll = useMemo(() => {
    return schools.reduce((sum, s) => {
      const q =
        (Number(s.quota_zonasi) || 0) +
        (Number(s.quota_afirmasi) || 0) +
        (Number(s.quota_prestasi) || 0) +
        (Number(s.quota_mutasi) || 0);
      return sum + (q || Number(s.quota_total) || 0);
    }, 0);
  }, [schools]);

  const appName = settings?.app_name || 'SIPMA';
  const appTagline = settings?.app_tagline || 'Sistem Penerimaan Murid Madrasah';
  const appLogo = settings?.app_logo;
  const academicYearText =
    settings?.academic_year_label ||
    (settings?.application_year ? `${settings.application_year}/${parseInt(settings.application_year, 10) + 1}` : '2027/2028');

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    onCheckStatus(searchQuery.trim());
  };

  const toggleFaq = (idx: number) => {
    setFaqOpen(faqOpen === idx ? null : idx);
  };

  const scrollToSection = useCallback((sectionId: string, cleanPath: string) => {
    if (typeof window !== 'undefined') {
      const targetUrl = cleanPath.startsWith('/') ? cleanPath : `/${cleanPath}`;
      if (window.location.pathname !== targetUrl || window.location.hash) {
        window.history.replaceState({ viewMode: 'landing', section: sectionId }, '', targetUrl);
      }
      if (sectionId === 'beranda') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      const el = document.getElementById(sectionId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sectionId = isLandingSectionPath(window.location.pathname);
    if (!sectionId || sectionId === 'beranda') return;
    const timer = window.setTimeout(() => {
      const el = document.getElementById(sectionId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 120);
    return () => window.clearTimeout(timer);
  }, []);

  const faqs = [
    {
      q: 'Apa itu Jalur Zonasi pada SIPMA Madrasah?',
      a: 'Jalur Zonasi memprioritaskan calon murid yang berdomisili paling dekat dengan lokasi madrasah tujuan berdasarkan titik koordinat GPS rumah yang divalidasi dengan Kartu Keluarga (KK).',
    },
    {
      q: 'Bagaimana cara menentukan titik koordinat rumah?',
      a: 'Saat mengisi formulir pendaftaran di langkah pemetaan lokasi, Anda cukup menggeser pin pada peta interaktif tepat di atas lokasi rumah atau menekan tombol "Gunakan Lokasi Sekarang".',
    },
    {
      q: 'Apa saja dokumen yang wajib diunggah?',
      a: 'Dokumen wajib meliputi Kartu Keluarga (KK), Akta Kelahiran, Pas Foto 3x4 berwarna, dan Surat Keterangan Lulus / Ijazah / Rapor, serta sertifikat/SK pendukung untuk jalur Prestasi atau Mutasi.',
    },
    {
      q: 'Apakah pendaftaran ini dipungut biaya?',
      a: 'Tidak. Seluruh proses pendaftaran murid baru melalui SIPMA Madrasah sepenuhnya gratis dan transparan tanpa pungutan biaya.',
    },
    {
      q: 'Bagaimana cara mencetak bukti pendaftaran?',
      a: 'Setelah menyelesaikan seluruh tahap formulir dan menekan tombol Submit Final, Anda dapat mengunduh Bukti Pendaftaran berformat resmi A4 lengkap dengan QR Code validasi langsung dari dashboard akun.',
    },
  ];

  const pathways = [
    {
      num: '01',
      category: 'Reguler · Domisili',
      title: 'Jalur Zonasi',
      quota: '50% – 60% kuota',
      desc: 'Diperuntukkan bagi calon murid yang berdomisili di dalam radius zonasi madrasah. Pemeringkatan dihitung otomatis berdasarkan jarak terdekat dari titik koordinat rumah ke madrasah tujuan.',
      specs: [
        'Titik koordinat rumah ditentukan pada peta interaktif',
        'Kartu Keluarga (KK) terbit minimal 1 tahun sebelum daftar',
      ],
    },
    {
      num: '02',
      category: 'Pemerataan & Luar Zonasi',
      title: 'Jalur Afirmasi',
      quota: '15% – 20% kuota',
      desc: 'Disediakan bagi calon murid dari keluarga ekonomi tidak mampu, penyandang disabilitas, maupun domisili di luar area zonasi dengan menyertakan Surat Pernyataan resmi dari aplikasi.',
      specs: [
        'Pemegang KIP / PKH / KKS / bukti DTKS (kategori ekonomi)',
        'Domisili di luar radius zonasi wajib melampirkan Surat Pernyataan bermaterai Rp 10.000',
      ],
    },
    {
      num: '03',
      category: 'Akademik & Tahfidz',
      title: 'Jalur Prestasi',
      quota: 'Hingga 20% kuota',
      desc: "Apresiasi bagi calon murid dengan rekam jejak kejuaraan sains, riset, olahraga, seni, keagamaan, serta hafalan Al-Qur'an (Tahfidz) tingkat Kabupaten/Kota hingga Internasional.",
      specs: [
        'Kejuaraan tingkat Kab/Kota, Provinsi, Nasional, atau Internasional',
        'Melampirkan sertifikat/piagam atau Syahadah Tahfidz resmi',
      ],
    },
    {
      num: '04',
      category: 'Penugasan & Guru',
      title: 'Jalur Mutasi Orang Tua',
      quota: '5% – 10% kuota',
      desc: 'Mengakomodasi calon murid yang berpindah domisili mengikuti penugasan kedinasan orang tua/wali kerja (Instansi Pemerintah, TNI, POLRI, BUMN, Swasta), serta putra-putri guru madrasah.',
      specs: [
        'Perpindahan tugas dibuktikan surat keputusan instansi',
        'Melampirkan SK Mutasi atau surat penugasan resmi',
      ],
    },
  ];

  const steps = [
    {
      step: '01',
      title: 'Buat Akun',
      desc: 'Daftar memakai Nama Lengkap, NIK, dan Email aktif untuk memperoleh Nomor Pendaftaran.',
    },
    {
      step: '02',
      title: 'Biodata & Peta',
      desc: 'Lengkapi data pribadi, orang tua, sekolah asal, dan tandai titik lokasi rumah pada peta.',
    },
    {
      step: '03',
      title: 'Unggah Berkas',
      desc: 'Unggah hasil pindai KK, Akta Kelahiran, Ijazah atau SKL, dan Pas Foto berwarna.',
    },
    {
      step: '04',
      title: 'Verifikasi Panitia',
      desc: 'Panitia madrasah memeriksa keabsahan berkas serta kesesuaian jalur pendaftaran.',
    },
    {
      step: '05',
      title: 'Pengumuman',
      desc: 'Pantau hasil seleksi dan unduh Bukti Pendaftaran resmi ber-QR Code.',
    },
  ];

  return (
    <div
      className="min-h-screen bg-[#f8fafc] dark:bg-[#0b1220] text-slate-900 dark:text-white flex flex-col w-full overflow-x-clip pt-[67px] transition-colors"
      id="sipma-landing-page"
    >
      {/* Minimal Fixed Header (Wordmark + Actions only, zero nav shortcut links) */}
      <header className="fixed top-0 inset-x-0 z-40 bg-white/95 dark:bg-[#0e1726]/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800/80 transition-colors">
        <div className="h-[3px] bg-gradient-to-r from-[#053b2e] via-[#0d7a5c] to-[#eab849]" />
        <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 h-16 flex items-center justify-between gap-6">
          <a
            href="/beranda"
            onClick={(e) => {
              e.preventDefault();
              scrollToSection('beranda', '/');
            }}
            className="flex items-center gap-2.5 shrink-0 hover:opacity-90 transition-opacity"
          >
            {appLogo ? (
              <img
                src={normalizeImageUrl(appLogo)}
                alt={appName}
                className="w-8 h-8 object-contain rounded-lg border border-slate-200 dark:border-slate-700 bg-white p-0.5 shrink-0"
                referrerPolicy="no-referrer"
                onError={(e) => handleImageError(e)}
              />
            ) : (
              <div className="w-8 h-8 rounded-lg bg-[#053b2e] text-white flex items-center justify-center font-bold text-sm shrink-0">
                {appName.charAt(0) || 'S'}
              </div>
            )}
            <span className="font-display font-bold text-base tracking-tight text-slate-950 dark:text-white whitespace-nowrap">
              {appName}
            </span>
          </a>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}
              title={isDark ? 'Mode Terang' : 'Mode Gelap'}
              className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#111c2d] hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-amber-300 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onNavigateToLogin}
              className="px-3.5 py-2 text-slate-800 dark:text-white hover:text-[#053b2e] dark:hover:text-emerald-400 font-semibold text-xs sm:text-[13px] rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Masuk
            </button>

            <button
              type="button"
              onClick={onNavigateToRegister}
              className="px-4 py-2 bg-[#065f46] hover:bg-[#054634] dark:bg-emerald-500 dark:hover:bg-emerald-400 text-white font-semibold text-xs sm:text-[13px] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Daftar Baru
            </button>
          </div>
        </div>
      </header>

      {/* Hero Banner with Uncropped Mobile Background Photo & Bounded Emerald-Gold Accents */}
      <section
        id="beranda"
        className="relative bg-[#053b2e] text-white overflow-hidden scroll-mt-16 md:min-h-[540px] lg:min-h-[600px] flex flex-col justify-center"
      >
        {/* Background Photo: uncropped full-width across top on mobile, full-bleed cover on tablet/PC */}
        {!heroImgFailed && (
          <img
            src={HERO_STUDENTS_IMAGE}
            alt="Siswa-siswi Madrasah Ibtidaiyah, Tsanawiyah, dan Aliyah tersenyum ceria di lingkungan sekolah"
            className="pointer-events-none absolute top-0 inset-x-0 w-full h-auto md:inset-0 md:h-full md:object-cover md:object-top"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
          />
        )}

        {/* Measured Contrast Scrim */}
        <div
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#04241c]/50 via-[#053b2e]/76 to-[#042c22] md:from-[#04211a]/62 md:via-[#05382c]/70 md:to-[#04221c]/88"
          aria-hidden="true"
        />

        {/* Subtle Institutional Geometric Pattern Texture */}
        <div
          className="pointer-events-none absolute inset-0 hero-emerald-ornament opacity-40"
          aria-hidden="true"
        />

        <div className="relative z-10 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 flex flex-col items-center justify-center text-center pt-16 sm:pt-24 md:py-16 lg:py-20 pb-12 sm:pb-16">
          <div className="relative w-full max-w-3xl mx-auto px-3 sm:px-10 py-6 sm:py-8 space-y-6">
            {/* Bounded Khatam geometric emerald & gold accents (non-full-screen) */}
            <MadrasahGeometricOrnament
              className="hidden sm:block absolute -left-14 -bottom-10 w-44 h-44 opacity-45"
              position="left"
            />
            <MadrasahGeometricOrnament
              className="hidden sm:block absolute -right-14 -top-8 w-44 h-44 opacity-45"
              position="right"
            />

            <div className="relative flex items-center justify-center">
              <MadrasahRuleDivider variant="hero" />
            </div>

            <div className="relative space-y-3">
              <p className="text-xs sm:text-[13px] font-semibold text-[#f3cd6a] tracking-wide tabular-nums [text-shadow:0_1px_8px_rgba(0,0,0,0.65)]">
                Tahun Ajaran {academicYearText}
              </p>

              <h1 className="font-display text-3xl sm:text-5xl lg:text-[3.25rem] font-bold tracking-tight leading-[1.12] text-white [text-wrap:balance] [text-shadow:0_2px_16px_rgba(0,0,0,0.5)]">
                Sistem Penerimaan Murid Baru Madrasah
              </h1>

              <p className="text-sm sm:text-base text-emerald-50/95 leading-relaxed max-w-2xl mx-auto [text-shadow:0_1px_8px_rgba(0,0,0,0.5)]">
                Pendaftaran murid jenjang MI, MTs, dan MA secara daring dengan pemetaan zonasi koordinat rumah serta verifikasi berkas terpusat.
              </p>
            </div>

            {/* Integrated Status Checker */}
            <div className="max-w-xl mx-auto pt-1">
              <form
                onSubmit={handleSearch}
                className="bg-white/95 dark:bg-[#0e1726]/95 backdrop-blur-xs p-1.5 rounded-xl flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5 border border-white/50 dark:border-slate-700 shadow-xl"
              >
                <div className="flex-1 flex items-center pl-3 gap-2.5">
                  <Search className="w-4 h-4 text-slate-500 dark:text-white shrink-0" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Masukkan No. Pendaftaran atau 16 digit NIK..."
                    className="w-full text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-white/70 outline-none bg-transparent font-medium py-2.5"
                  />
                </div>
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-[#065f46] hover:bg-[#054634] text-white font-semibold text-xs sm:text-sm rounded-lg transition-colors shrink-0 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span>Cek Status</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            </div>

            {/* Primary & Secondary Action Row */}
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={onNavigateToRegister}
                className="px-6 py-3 bg-[#eab849] hover:bg-[#f0c65d] text-slate-950 font-bold text-xs sm:text-sm rounded-xl transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap shadow-md"
              >
                <span>Daftar Calon Murid</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onNavigateToLogin}
                className="px-6 py-3 bg-[#042f24]/65 hover:bg-[#042f24]/90 backdrop-blur-xs text-white font-semibold text-xs sm:text-sm rounded-xl border border-white/45 transition-colors cursor-pointer whitespace-nowrap"
              >
                Masuk Portal Akun
              </button>
            </div>

            <div className="relative pt-2 flex justify-center">
              <MadrasahRuleDivider variant="compact" />
            </div>
          </div>
        </div>
      </section>

      {/* Architectural 4-Column Institutional Summary Strip (Real Live Data) */}
      <section
        aria-label="Ringkasan Penerimaan"
        className="bg-white dark:bg-[#111c2d] border-b border-slate-200 dark:border-slate-800/80 transition-colors"
      >
        <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
          <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800/80">
            <div className="py-6 sm:py-7 px-3 sm:px-6 text-center lg:text-left">
              <div className="font-display text-2xl sm:text-3xl font-bold text-slate-950 dark:text-white tabular-nums">
                {schools.length}
              </div>
              <div className="text-xs font-medium text-slate-500 dark:text-white mt-1">
                Madrasah Terdaftar
              </div>
            </div>

            <div className="py-6 sm:py-7 px-3 sm:px-6 text-center lg:text-left">
              <div className="font-display text-2xl sm:text-3xl font-bold text-slate-950 dark:text-white tabular-nums">
                {totalQuotaAll}
              </div>
              <div className="text-xs font-medium text-slate-500 dark:text-white mt-1">
                Total Daya Tampung Kursi
              </div>
            </div>

            <div className="py-6 sm:py-7 px-3 sm:px-6 text-center lg:text-left">
              <div className="font-display text-2xl sm:text-3xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                {applications.length}
              </div>
              <div className="text-xs font-medium text-slate-500 dark:text-white mt-1">
                Calon Murid Mendaftar
              </div>
            </div>

            <div className="py-6 sm:py-7 px-3 sm:px-6 text-center lg:text-left">
              <div className="font-display text-2xl sm:text-3xl font-bold text-slate-950 dark:text-white tabular-nums">
                4 Jalur
              </div>
              <div className="text-xs font-medium text-slate-500 dark:text-white mt-1">
                Gratis Tanpa Biaya Pendaftaran
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5-Step Connected Admission Flow */}
      <section
        id="alur"
        className="py-16 sm:py-20 bg-[#f8fafc] dark:bg-[#0b1220] border-b border-slate-200 dark:border-slate-800/80 scroll-mt-16 transition-colors"
      >
        <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 space-y-10">
          <div className="max-w-2xl space-y-2">
            <div className="flex items-center gap-1.5">
              <span className="w-8 h-1 rounded-full bg-[#065f46] dark:bg-emerald-500" />
              <span className="w-2.5 h-1 rounded-full bg-[#eab849]" />
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
              Alur Pendaftaran
            </h2>
            <p className="text-sm text-slate-600 dark:text-white leading-relaxed">
              Lima tahapan terstruktur mulai dari pembuatan akun hingga pencetakan bukti pendaftaran resmi ber-QR Code.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {steps.map((s) => (
              <div
                key={s.step}
                className="relative bg-white dark:bg-[#111c2d] border border-slate-200 dark:border-slate-800/80 rounded-2xl p-5 flex flex-col justify-between gap-4 transition-colors"
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800/80 pb-3">
                  <span className="font-mono text-lg font-bold text-[#065f46] dark:text-emerald-400 tabular-nums">
                    {s.step}
                  </span>
                  <span className="w-6 h-[2px] rounded-full bg-[#eab849]/80" aria-hidden="true" />
                </div>
                <div className="space-y-1.5">
                  <h3 className="font-display font-bold text-[15px] text-slate-950 dark:text-white leading-snug">
                    {s.title}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-white leading-relaxed">
                    {s.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4 Pathways Specification Grid */}
      <section
        id="jalur"
        className="py-16 sm:py-20 bg-white dark:bg-[#0e1726] border-b border-slate-200 dark:border-slate-800/80 scroll-mt-16 transition-colors"
      >
        <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 space-y-10">
          <div className="max-w-2xl space-y-2">
            <div className="flex items-center gap-1.5">
              <span className="w-8 h-1 rounded-full bg-[#065f46] dark:bg-emerald-500" />
              <span className="w-2.5 h-1 rounded-full bg-[#eab849]" />
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
              Jalur Pendaftaran &amp; Ketentuan
            </h2>
            <p className="text-sm text-slate-600 dark:text-white leading-relaxed">
              Ketentuan kuota serta persyaratan masing-masing jalur seleksi yang tersedia pada madrasah tujuan.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {pathways.map((p) => (
              <div
                key={p.num}
                className="flex flex-col justify-between rounded-2xl bg-[#f8fafc] dark:bg-[#111c2d] border border-slate-200 dark:border-slate-800/80 overflow-hidden transition-colors"
              >
                <div className="h-[3px] bg-gradient-to-r from-[#065f46] via-emerald-500 to-[#eab849]" />
                <div className="p-6 flex-1 flex flex-col justify-between space-y-5">
                  <div className="space-y-3">
                    <div className="flex items-baseline justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800/80 pb-3.5">
                      <div>
                        <div className="text-xs font-medium text-slate-500 dark:text-white">
                          {p.num}. {p.category}
                        </div>
                        <h3 className="font-display text-lg font-bold text-slate-950 dark:text-white mt-0.5">
                          {p.title}
                        </h3>
                      </div>
                      <div className="text-xs font-mono font-semibold text-[#065f46] dark:text-emerald-400 tabular-nums shrink-0">
                        {p.quota}
                      </div>
                    </div>

                    <p className="text-xs sm:text-sm text-slate-700 dark:text-white leading-relaxed">
                      {p.desc}
                    </p>
                  </div>

                  <ul className="pt-3.5 border-t border-slate-200/80 dark:border-slate-800/80 space-y-2 text-xs text-slate-700 dark:text-white">
                    {p.specs.map((spec) => (
                      <li key={spec} className="flex items-start gap-2.5">
                        <Check className="w-3.5 h-3.5 text-[#065f46] dark:text-emerald-400 shrink-0 mt-0.5" />
                        <span>{spec}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Registered Madrasah Directory */}
      <section
        id="madrasah"
        className="py-16 sm:py-20 bg-[#f8fafc] dark:bg-[#0b1220] border-b border-slate-200 dark:border-slate-800/80 scroll-mt-16 transition-colors"
      >
        <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-2 max-w-2xl">
              <div className="flex items-center gap-1.5">
                <span className="w-8 h-1 rounded-full bg-[#065f46] dark:bg-emerald-500" />
                <span className="w-2.5 h-1 rounded-full bg-[#eab849]" />
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
                Daftar Madrasah Terdaftar
              </h2>
              <p className="text-sm text-slate-600 dark:text-white">
                Pilih kartu madrasah untuk melihat informasi lengkap, rincian kuota jalur, peta lokasi, dan kontak resmi madrasah.
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <div className="text-xs font-semibold text-slate-700 dark:text-white tabular-nums">
                {schools.length} madrasah aktif
              </div>
              {schools.length > 1 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => slideSchools('prev')}
                    disabled={!canSlidePrev}
                    aria-label="Geser daftar madrasah ke kiri"
                    className="w-9 h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111c2d] hover:border-[#065f46] dark:hover:border-emerald-500 text-slate-700 dark:text-white flex items-center justify-center transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => slideSchools('next')}
                    disabled={!canSlideNext}
                    aria-label="Geser daftar madrasah ke kanan"
                    className="w-9 h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111c2d] hover:border-[#065f46] dark:hover:border-emerald-500 text-slate-700 dark:text-white flex items-center justify-center transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {schools.length === 0 ? (
            <div className="p-12 rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#111c2d] text-center space-y-2">
              <Building2 className="w-7 h-7 text-slate-400 mx-auto" />
              <div className="text-sm font-semibold text-slate-900 dark:text-white">Data madrasah sedang dimuat</div>
              <p className="text-xs text-slate-600 dark:text-white">
                Daftar madrasah aktif akan tampil setelah sinkronisasi data selesai.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div
                ref={schoolsSliderRef}
                onScroll={updateSchoolSliderButtons}
                className="flex flex-row items-stretch gap-5 overflow-x-auto snap-x snap-mandatory scroll-smooth no-scrollbar pb-2 -mx-1 px-1"
              >
                {schools.map((school) => {
                  const totalQuota =
                    (Number(school.quota_zonasi) || 0) +
                    (Number(school.quota_afirmasi) || 0) +
                    (Number(school.quota_prestasi) || 0) +
                    (Number(school.quota_mutasi) || 0) ||
                    Number(school.quota_total) ||
                    0;
                  const acceptedCount = acceptedCountBySchool[school.school_id] || 0;
                  const remainingQuota = Math.max(0, totalQuota - acceptedCount);
                  const isQuotaFull = totalQuota > 0 && remainingQuota === 0;
                  const fillPercent = totalQuota > 0 ? Math.min(100, Math.round((acceptedCount / totalQuota) * 100)) : 0;

                  return (
                    <article
                      key={school.school_id}
                      role="button"
                      tabIndex={0}
                      onClick={() => onSelectSchool(school)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectSchool(school);
                        }
                      }}
                      className="w-[84vw] max-w-[345px] sm:w-[350px] sm:max-w-none lg:w-[370px] shrink-0 snap-start flex flex-col justify-between bg-white dark:bg-[#111c2d] rounded-2xl border border-slate-200 dark:border-slate-800/80 hover:border-[#065f46] dark:hover:border-emerald-500/70 transition-colors overflow-hidden cursor-pointer group focus-visible:outline-2 focus-visible:outline-emerald-500"
                      aria-label={`Lihat profil lengkap dan kontak ${school.school_name}`}
                    >
                      <div>
                        <div className="h-[3px] bg-gradient-to-r from-[#053b2e] via-[#065f46] to-[#eab849]" />
                        <div className="p-5 space-y-3.5">
                          <div className="flex items-start gap-3">
                            {school.logo_url ? (
                              <img
                                src={normalizeImageUrl(school.logo_url)}
                                alt={school.school_name}
                                className="w-10 h-10 object-contain rounded-lg border border-slate-200 dark:border-slate-700 bg-white p-0.5 shrink-0"
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                  (e.target as HTMLElement).style.display = 'none';
                                }}
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-emerald-500/10 text-[#053b2e] dark:text-emerald-400 border border-slate-200 dark:border-emerald-500/20 flex items-center justify-center font-bold text-xs shrink-0">
                                {school.level || 'M'}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="text-[11px] font-mono text-slate-500 dark:text-white tabular-nums">
                                Jenjang {school.level} · NSM {school.nsm}
                              </div>
                              <h3 className="font-display font-bold text-base text-slate-950 dark:text-white group-hover:text-[#065f46] dark:group-hover:text-emerald-400 transition-colors leading-snug mt-0.5">
                                {school.school_name}
                              </h3>
                            </div>
                          </div>

                          <p className="text-xs text-slate-600 dark:text-white line-clamp-2 flex items-start gap-1.5 leading-relaxed">
                            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                            <span>{school.address || '-'}</span>
                          </p>

                          <div
                            onClick={(e) => e.stopPropagation()}
                            onKeyDown={(e) => e.stopPropagation()}
                          >
                            <SchoolMiniLocationMap school={school} />
                          </div>
                        </div>
                      </div>

                      <div className="border-t border-slate-200 dark:border-slate-800/80 bg-slate-50/70 dark:bg-[#0e1726]/70 px-5 py-3.5 space-y-2.5 text-xs tabular-nums">
                        <div className="grid grid-cols-3 gap-2 items-center">
                          <div>
                            <div className="text-[11px] text-slate-500 dark:text-white">Radius Zonasi</div>
                            <div className="font-semibold text-slate-950 dark:text-white">{school.zoning_radius_km} km</div>
                          </div>
                          <div className="text-center border-x border-slate-200 dark:border-slate-800 px-1">
                            <div className="text-[11px] text-slate-500 dark:text-white">Daya Tampung</div>
                            <div className="font-semibold text-slate-950 dark:text-white">{totalQuota} Kursi</div>
                          </div>
                          <div className="text-right">
                            <div className="text-[11px] text-slate-500 dark:text-white">Sisa Kuota</div>
                            <div
                              className={`font-bold ${
                                isQuotaFull
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : remainingQuota <= Math.max(3, Math.floor(totalQuota * 0.15)) && totalQuota > 0
                                  ? 'text-amber-600 dark:text-amber-300'
                                  : 'text-[#065f46] dark:text-emerald-400'
                              }`}
                            >
                              {isQuotaFull ? 'Penuh' : `${remainingQuota} Kursi`}
                            </div>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-[width] duration-300 ${
                                isQuotaFull ? 'bg-rose-500' : 'bg-emerald-500'
                              }`}
                              style={{ width: `${fillPercent}%` }}
                            />
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-white">
                            <span>Diterima: <strong className="text-slate-900 dark:text-white">{acceptedCount}</strong> murid</span>
                            <span>Tersisa: <strong className={isQuotaFull ? 'text-rose-600 dark:text-rose-400' : 'text-[#065f46] dark:text-emerald-400'}>{remainingQuota}</strong> kursi</span>
                          </div>
                        </div>

                        <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between text-[#065f46] dark:text-emerald-400 font-semibold">
                          <span>Lihat Profil &amp; Kontak</span>
                          <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              {schools.length > 1 && (
                <div className="flex items-center justify-end gap-1.5 text-[11px] font-medium text-slate-500 dark:text-white">
                  <span>Geser ke samping untuk melihat semua madrasah</span>
                  <ArrowRight className="w-3 h-3" />
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Official Announcements & FAQ (Balanced 12-Col Layout on Desktop) */}
      <section className="py-16 sm:py-20 bg-white dark:bg-[#0e1726] transition-colors">
        <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
          <div className={`grid grid-cols-1 ${announcements.length > 0 ? 'lg:grid-cols-12 gap-10 lg:gap-12' : ''}`}>
            {announcements.length > 0 && (
              <div id="pengumuman" className="lg:col-span-5 space-y-6 scroll-mt-16">
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5">
                    <span className="w-8 h-1 rounded-full bg-[#065f46] dark:bg-emerald-500" />
                    <span className="w-2.5 h-1 rounded-full bg-[#eab849]" />
                  </div>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
                    Pengumuman &amp; Edaran
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-white">
                    Pemberitahuan resmi jadwal dan ketentuan dari panitia penerimaan.
                  </p>
                </div>

                <div className="divide-y divide-slate-200 dark:divide-slate-800/80 border border-slate-200 dark:border-slate-800/80 rounded-2xl bg-[#f8fafc] dark:bg-[#111c2d] overflow-hidden">
                  {announcements.slice(0, 5).map((a) => (
                    <article key={a.announcement_id} className="p-5 space-y-1.5">
                      <div className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {a.date}
                      </div>
                      <h3 className="font-display font-bold text-sm text-slate-950 dark:text-white leading-snug">
                        {a.title}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-white line-clamp-3 leading-relaxed">
                        {a.content}
                      </p>
                    </article>
                  ))}
                </div>
              </div>
            )}

            <div id="faq" className={`${announcements.length > 0 ? 'lg:col-span-7' : ''} space-y-6 scroll-mt-16`}>
              <div className="space-y-2">
                <div className="flex items-center gap-1.5">
                  <span className="w-8 h-1 rounded-full bg-[#065f46] dark:bg-emerald-500" />
                  <span className="w-2.5 h-1 rounded-full bg-[#eab849]" />
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
                  Pusat Bantuan
                </h2>
                <p className="text-sm text-slate-600 dark:text-white">
                  Pertanyaan yang sering diajukan mengenai proses pendaftaran dan verifikasi berkas.
                </p>
              </div>

              <div className="w-full border border-slate-200 dark:border-slate-800/80 rounded-2xl divide-y divide-slate-200 dark:divide-slate-800/80 overflow-hidden bg-[#f8fafc] dark:bg-[#111c2d]">
                {faqs.map((f, idx) => (
                  <div key={f.q}>
                    <button
                      type="button"
                      onClick={() => toggleFaq(idx)}
                      className={`w-full px-5 py-4 text-left font-semibold text-xs sm:text-sm flex items-center justify-between gap-4 cursor-pointer transition-colors ${
                        faqOpen === idx
                          ? 'bg-white dark:bg-[#162338] text-[#053b2e] dark:text-emerald-400'
                          : 'bg-transparent text-slate-900 dark:text-white hover:bg-white/70 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <span>{f.q}</span>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-500 dark:text-white transition-transform shrink-0 ${
                          faqOpen === idx ? 'rotate-180 text-[#053b2e] dark:text-emerald-400' : ''
                        }`}
                      />
                    </button>
                    {faqOpen === idx && (
                      <div className="px-5 pb-5 pt-2 text-xs sm:text-sm text-slate-700 dark:text-white leading-relaxed bg-white dark:bg-[#162338] border-t border-slate-100 dark:border-slate-800/80">
                        {f.a}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Authoritative Institutional Footer */}
      <footer className="relative overflow-hidden bg-[#053b2e] dark:bg-[#08121c] border-t border-emerald-950 dark:border-slate-800 text-white py-9 mt-auto">
        <MadrasahGeometricOrnament
          className="hidden sm:block absolute -right-10 -bottom-16 w-48 h-48 opacity-25 dark:opacity-15"
          position="right"
        />
        <div className="relative w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 flex flex-col md:flex-row items-center justify-between gap-5 text-xs">
          <div className="flex items-center gap-3">
            {appLogo ? (
              <img
                src={normalizeImageUrl(appLogo)}
                alt={appName}
                className="w-9 h-9 object-contain rounded-lg border border-white/20 bg-white p-0.5 shrink-0"
                referrerPolicy="no-referrer"
                onError={(e) => handleImageError(e)}
              />
            ) : (
              <div className="w-9 h-9 rounded-lg bg-white/10 border border-white/20 text-white flex items-center justify-center font-bold">
                {appName.charAt(0) || 'S'}
              </div>
            )}
            <div>
              <div className="font-display font-bold text-white text-sm">
                {appName} · {appTagline}
              </div>
              <div className="text-xs text-[#f3cd6a] mt-0.5">
                Madrasah Mandiri Berprestasi · Tahun Ajaran {academicYearText}
              </div>
            </div>
          </div>

          <div className="text-center md:text-right text-xs text-emerald-100/85">
            &copy; 2027 {appName}. Seluruh hak cipta dilindungi.
          </div>
        </div>
      </footer>
    </div>
  );
};
