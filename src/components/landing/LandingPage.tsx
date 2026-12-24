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
} from 'lucide-react';
import { School, Announcement, SystemSettings, Application } from '../../types/sipma';
import { normalizeImageUrl, handleImageError } from '../../utils/imageUrl';
import { SchoolMiniLocationMap } from '../map/SchoolMiniLocationMap';
import { isLandingSectionPath } from '../../utils/router';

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
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [faqOpen, setFaqOpen] = useState<number | null>(null);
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

  // Navigate to a landing section using clean URL paths (zero '#' hash)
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

  // Auto-scroll when opening a direct clean section URL (e.g. /alur-pendaftaran, /daftar-madrasah)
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

  const heroShortcutLinks = useMemo(() => {
    const items = [
      { label: 'Beranda', id: 'beranda', path: '/beranda' },
      { label: 'Alur Pendaftaran', id: 'alur', path: '/alur-pendaftaran' },
      { label: 'Jalur Pendaftaran', id: 'jalur', path: '/jalur-pendaftaran' },
      { label: 'Daftar Madrasah', id: 'madrasah', path: '/daftar-madrasah' },
    ];
    if (announcements.length > 0) {
      items.push({ label: 'Pengumuman', id: 'pengumuman', path: '/pengumuman' });
    }
    items.push({ label: 'Pusat Bantuan', id: 'faq', path: '/pusat-bantuan' });
    return items;
  }, [announcements.length]);

  const faqs = [
    {
      q: 'Apa itu Jalur Zonasi pada SIPMA Madrasah?',
      a: 'Jalur Zonasi memprioritaskan calon murid yang berdomisili paling dekat dengan lokasi madrasah tujuan berdasarkan titik koordinat GPS rumah yang divalidasi dengan Kartu Keluarga (KK).',
    },
    {
      q: 'Bagaimana cara menentukan titik koordinat rumah?',
      a: 'Saat mengisi formulir pendaftaran di langkah 5, Anda cukup menggeser pin merah pada peta interaktif tepat di atas lokasi rumah atau menggunakan tombol "Gunakan Lokasi Sekarang".',
    },
    {
      q: 'Apa saja dokumen yang wajib diunggah?',
      a: 'Dokumen wajib meliputi Kartu Keluarga (KK), Akta Kelahiran, Pas Foto 3x4 berwarna, dan Surat Keterangan Lulus / Ijazah / Rapor, serta sertifikat/SK pendukung jika memilih jalur Prestasi atau Mutasi.',
    },
    {
      q: 'Apakah pendaftaran ini dipungut biaya?',
      a: 'Tidak, seluruh proses pendaftaran murid baru melalui SIPMA Madrasah sepenuhnya gratis dan transparan tanpa pungutan biaya.',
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
      desc: 'Diperuntukkan bagi calon murid yang berdomisili di dalam radius zonasi madrasah. Pemeringkatan dihitung otomatis berdasarkan jarak garis lurus terdekat dari titik koordinat rumah ke madrasah tujuan.',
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
      desc: 'Disediakan bagi calon murid dari keluarga ekonomi tidak mampu, penyandang disabilitas, maupun calon murid yang berdomisili jauh di luar area zonasi dengan menyertakan Surat Pernyataan yang tersedia di dalam aplikasi.',
      specs: [
        'Pemegang KIP / PKH / KKS / bukti DTKS (kategori ekonomi)',
        'Domisili di luar radius zonasi wajib melampirkan Surat Pernyataan dari aplikasi (bermaterai Rp 10.000)',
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
      title: 'Buat Akun Calon Murid',
      desc: 'Daftar memakai Nama Lengkap, NIK, dan Email aktif untuk memperoleh Nomor Pendaftaran.',
    },
    {
      step: '02',
      title: 'Biodata & Titik Peta',
      desc: 'Lengkapi data pribadi, orang tua, asal sekolah, serta tandai titik lokasi rumah pada peta.',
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
      title: 'Hasil & Bukti Daftar',
      desc: 'Pantau pengumuman kelulusan dan unduh Bukti Pendaftaran resmi ber-QR Code.',
    },
  ];

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col w-full overflow-x-clip pt-[69px]" id="sipma-landing-page">
      {/* Clean Three-Zone Editorial Top Bar (Fixed to viewport top so it stays put while scrolling) */}
      <header className="fixed top-0 inset-x-0 z-40 bg-white/98 backdrop-blur-xs border-b border-slate-200 shadow-xs">
        <div className="h-1 bg-gradient-to-r from-[#053b2e] via-[#065f46] to-amber-500" />
        <div className="w-full px-4 sm:px-6 md:px-8 lg:px-10 xl:px-12 h-16 flex items-center justify-between gap-6">
          {/* Zone 1: Wordmark */}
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
                className="w-8 h-8 object-contain rounded-lg border border-slate-200 bg-white p-0.5 shrink-0"
                referrerPolicy="no-referrer"
                onError={(e) => handleImageError(e)}
              />
            ) : (
              <div className="w-8 h-8 rounded-lg bg-[#053b2e] text-white flex items-center justify-center font-bold text-sm shrink-0">
                {appName.charAt(0) || 'S'}
              </div>
            )}
            <span className="font-display font-bold text-base tracking-tight text-slate-950 whitespace-nowrap">
              {appName}
            </span>
          </a>

          {/* Zone 3: Actions */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onNavigateToLogin}
              className="px-3.5 py-2 text-slate-800 hover:text-[#053b2e] font-semibold text-xs rounded-lg hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Masuk
            </button>

            <button
              type="button"
              onClick={onNavigateToRegister}
              className="px-4 py-2 bg-[#065f46] hover:bg-[#054634] text-white font-semibold text-xs rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Daftar Baru
            </button>
          </div>
        </div>
      </header>

      {/* Authoritative Editorial Hero: Crisp Full-Width Top Photo with Light Bottom Blur into Solid Emerald */}
      <section id="beranda" className="relative bg-[#053b2e] text-white border-b border-emerald-950 overflow-hidden scroll-mt-16">
        {/* Transparent Shortcut Links Floating Directly Over Top Edge of Hero Photo (White Text, Green Shadow, Never Clipped) */}
        <nav
          aria-label="Pintasan Halaman"
          className="absolute top-0 inset-x-0 z-20 pt-2 sm:pt-3.5 md:pt-5 px-2.5 sm:px-6 pointer-events-auto"
        >
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 sm:gap-x-6 sm:gap-y-1.5 md:gap-x-8 lg:gap-x-11 w-full">
            {heroShortcutLinks.map((item) => (
              <a
                key={item.id}
                href={item.path}
                onClick={(e) => {
                  e.preventDefault();
                  scrollToSection(item.id, item.path);
                }}
                className="text-white hover:text-amber-200 active:text-amber-200 text-[10px] sm:text-xs md:text-[13px] font-extrabold leading-tight tracking-wide transition-colors whitespace-nowrap shrink-0 cursor-pointer [text-shadow:0_0_6px_#053b2e,0_1px_3px_#042f24,0_0_12px_rgba(5,59,46,0.95)] hover:underline underline-offset-4"
              >
                {item.label}
              </a>
            ))}
          </div>
        </nav>

        {/* Top Frameless Full-Width Photo Layer sitting above the #053b2e background layer */}
        {!heroImgFailed && (
          <div className="relative z-10 w-full overflow-hidden">
            <div className="relative w-full aspect-[2173/724] overflow-hidden">
              {/* Soft blurred & slightly desaturated bottom edge of the photo itself */}
              <img
                src={HERO_STUDENTS_IMAGE}
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 w-full h-full object-cover object-top hero-photo-blur-layer block"
                referrerPolicy="no-referrer"
              />
              {/* Crisp upper photo dissolving smoothly into transparency to reveal the blurred edge and background */}
              <img
                src={HERO_STUDENTS_IMAGE}
                alt="Siswa-siswi Madrasah Ibtidaiyah, Tsanawiyah, dan Aliyah tersenyum ceria di lingkungan sekolah"
                className="relative z-10 w-full h-full object-cover object-top hero-photo-mask-top block"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
              />
            </div>
          </div>
        )}

        {/* Hero Text, Tracker Form & Action Buttons over textured emerald backdrop */}
        <div
          className={`relative z-10 w-full px-4 sm:px-6 md:px-8 lg:px-10 xl:px-12 text-center overflow-hidden ${
            !heroImgFailed ? 'pt-3 sm:pt-4 md:pt-5' : 'pt-12 sm:pt-16'
          } pb-10 sm:pb-12 lg:pb-14`}
        >
          {/* Subtle Geometric Islamic Lattice & Soft Ambient Glows */}
          <div className="pointer-events-none absolute inset-0 hero-emerald-ornament" aria-hidden="true" />
          <div
            className="pointer-events-none absolute inset-x-0 top-0 h-44 bg-[radial-gradient(ellipse_60%_75%_at_50%_0%,rgba(16,185,129,0.22),transparent_72%)]"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -bottom-24 -left-20 w-72 h-72 rounded-full opacity-20 blur-3xl bg-emerald-400"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -bottom-24 -right-20 w-72 h-72 rounded-full opacity-15 blur-3xl bg-amber-400"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none hidden sm:block absolute -left-24 -bottom-24 w-64 h-64 rounded-full border border-amber-300/15"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none hidden sm:block absolute -left-16 -bottom-16 w-48 h-48 rounded-full border border-emerald-300/15"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none hidden sm:block absolute -right-24 -bottom-24 w-64 h-64 rounded-full border border-amber-300/15"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none hidden sm:block absolute -right-16 -bottom-16 w-48 h-48 rounded-full border border-emerald-300/15"
            aria-hidden="true"
          />

          <div className="relative z-10 w-full space-y-5 sm:space-y-6">
            <div className="space-y-2.5 sm:space-y-3">
              <div className="inline-flex items-center justify-center gap-2 text-xs font-semibold text-amber-300 tracking-wide tabular-nums">
                <span className="w-5 h-0.5 bg-amber-400 rounded-full shrink-0" aria-hidden="true" />
                <span>Tahun Ajaran {academicYearText}</span>
                <span className="w-5 h-0.5 bg-amber-400 rounded-full shrink-0" aria-hidden="true" />
              </div>

              <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.65rem] font-bold tracking-tight leading-[1.14] text-white">
                Sistem Penerimaan Murid Baru Madrasah
              </h1>

              <p className="text-sm sm:text-base text-emerald-100 leading-relaxed max-w-2xl mx-auto">
                Portal resmi pendaftaran murid jenjang MI, MTs, dan MA dengan pemetaan zonasi koordinat rumah serta verifikasi berkas terpusat.
              </p>
            </div>

            {/* Integrated Registration Tracker */}
            <div className="max-w-xl mx-auto">
              <form
                onSubmit={handleSearch}
                className="bg-white p-1.5 rounded-lg flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5 border border-emerald-950/30 shadow-md"
              >
                <div className="flex-1 flex items-center pl-2.5 gap-2">
                  <Search className="w-4 h-4 text-slate-500 shrink-0" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Masukkan No. Pendaftaran atau NIK..."
                    className="w-full text-xs sm:text-sm text-slate-900 placeholder:text-slate-500 outline-none bg-transparent font-medium py-2"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2.5 bg-[#065f46] hover:bg-[#054634] text-white font-semibold text-xs sm:text-sm rounded-md transition-colors shrink-0 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span>Cek Status</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            </div>

            {/* Primary CTA Row */}
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onNavigateToRegister}
                className="px-5 py-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs sm:text-sm rounded-lg transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap shadow-xs"
              >
                <span>Daftar Calon Murid</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onNavigateToLogin}
                className="px-5 py-2.5 bg-white/10 hover:bg-white/18 text-white font-semibold text-xs sm:text-sm rounded-lg border border-emerald-200/45 transition-colors cursor-pointer whitespace-nowrap"
              >
                Masuk Portal Akun
              </button>
            </div>

            {/* Plain Unboxed Institutional Facts */}
            <div className="pt-4 border-t border-white/15 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs text-emerald-100 tabular-nums max-w-2xl mx-auto">
              <span>
                <strong className="text-white font-semibold">{schools.length}</strong> Madrasah Terdaftar
              </span>
              <span className="text-white/40" aria-hidden="true">·</span>
              <span>
                <strong className="text-white font-semibold">4</strong> Jalur Seleksi
              </span>
              <span className="text-white/40" aria-hidden="true">·</span>
              <span>Gratis Tanpa Biaya Pendaftaran</span>
            </div>
          </div>
        </div>
        <div className="relative z-10 h-1 bg-gradient-to-r from-amber-400/85 via-emerald-500/70 to-transparent" />
      </section>

      {/* 5-Step Admission Ledger (Pure White Background, Bounded Heading Accent Only) */}
      <section id="alur" className="py-16 sm:py-20 bg-white border-b border-slate-200 scroll-mt-16">
        <div className="w-full px-4 sm:px-6 md:px-8 lg:px-10 xl:px-12 space-y-8">
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <span className="w-8 h-1 rounded-full bg-[#065f46]" />
              <span className="w-2.5 h-1 rounded-full bg-amber-500" />
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-950">
              Alur Pendaftaran
            </h2>
            <p className="text-sm text-slate-600">
              Lima tahapan pelaksanaan mulai dari pembuatan akun hingga pencetakan bukti pendaftaran resmi.
            </p>
          </div>

          <div className="border border-slate-200 rounded-xl bg-[#FAFBF9] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 sm:divide-x divide-slate-200 overflow-hidden">
            {steps.map((s) => (
              <div key={s.step} className="p-5 sm:p-6 flex flex-col justify-between gap-3">
                <div className="space-y-2.5">
                  <div className="font-mono text-xs font-bold text-[#065f46] tabular-nums">
                    Langkah {s.step}
                  </div>
                  <h3 className="font-display font-bold text-sm text-slate-950 leading-snug">
                    {s.title}
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {s.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4 Pathways Specification Grid (Pure White Background, Bounded Card Trim) */}
      <section id="jalur" className="py-16 sm:py-20 bg-white border-b border-slate-200 scroll-mt-16">
        <div className="w-full px-4 sm:px-6 md:px-8 lg:px-10 xl:px-12 space-y-8">
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <span className="w-8 h-1 rounded-full bg-[#065f46]" />
              <span className="w-2.5 h-1 rounded-full bg-amber-500" />
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-950">
              Jalur Pendaftaran &amp; Ketentuan
            </h2>
            <p className="text-sm text-slate-600">
              Ketentuan kuota serta persyaratan masing-masing jalur seleksi yang tersedia pada madrasah tujuan.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {pathways.map((p) => (
              <div
                key={p.num}
                className="flex flex-col justify-between rounded-xl bg-white border border-slate-200 overflow-hidden"
              >
                <div className="h-1 bg-gradient-to-r from-[#065f46] to-amber-500/80" />
                <div className="p-6 flex-1 flex flex-col justify-between space-y-5">
                <div className="space-y-3">
                  <div className="flex items-baseline justify-between gap-3 border-b border-slate-100 pb-3">
                    <div>
                      <div className="text-xs font-medium text-slate-500">
                        {p.num}. {p.category}
                      </div>
                      <h3 className="font-display text-lg font-bold text-slate-950 mt-0.5">
                        {p.title}
                      </h3>
                    </div>
                    <div className="text-xs font-mono font-semibold text-[#065f46] tabular-nums shrink-0">
                      {p.quota}
                    </div>
                  </div>

                  <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                    {p.desc}
                  </p>
                </div>

                <ul className="pt-3.5 border-t border-slate-100 space-y-2 text-xs text-slate-700">
                  {p.specs.map((spec) => (
                    <li key={spec} className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-[#065f46] shrink-0 mt-0.5" />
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

      {/* Registered Madrasah Directory (Pure White Background, Embedded Location Map + Clickable Detail) */}
      <section id="madrasah" className="py-16 sm:py-20 bg-white border-b border-slate-200 scroll-mt-16">
        <div className="w-full px-4 sm:px-6 md:px-8 lg:px-10 xl:px-12 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                <span className="w-8 h-1 rounded-full bg-[#065f46]" />
                <span className="w-2.5 h-1 rounded-full bg-amber-500" />
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-950">
                Daftar Madrasah Terdaftar
              </h2>
              <p className="text-sm text-slate-600">
                Klik kartu madrasah untuk melihat informasi lengkap, rincian kuota jalur, peta lokasi, dan tombol kontak resmi madrasah.
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <div className="text-xs font-semibold text-slate-700 tabular-nums">
                {schools.length} madrasah aktif
              </div>
              {schools.length > 1 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => slideSchools('prev')}
                    disabled={!canSlidePrev}
                    aria-label="Geser daftar madrasah ke kiri"
                    className="w-8 h-8 rounded-full border border-slate-300 bg-white hover:bg-slate-50 hover:border-[#065f46] text-slate-700 hover:text-[#065f46] flex items-center justify-center transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => slideSchools('next')}
                    disabled={!canSlideNext}
                    aria-label="Geser daftar madrasah ke kanan"
                    className="w-8 h-8 rounded-full border border-slate-300 bg-white hover:bg-slate-50 hover:border-[#065f46] text-slate-700 hover:text-[#065f46] flex items-center justify-center transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {schools.length === 0 ? (
            <div className="p-10 rounded-xl border border-slate-200 bg-[#FAFBF9] text-center space-y-2">
              <Building2 className="w-7 h-7 text-slate-500 mx-auto" />
              <div className="text-sm font-semibold text-slate-900">Data madrasah sedang dimuat</div>
              <p className="text-xs text-slate-600">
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
                    (Number(school.quota_mutasi) || 0);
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
                      className="w-[84vw] max-w-[340px] sm:w-[340px] sm:max-w-none lg:w-[360px] xl:w-[375px] shrink-0 snap-start flex flex-col justify-between bg-white rounded-xl border border-slate-200 hover:border-[#065f46] hover:shadow-md transition-all overflow-hidden cursor-pointer group focus-visible:outline-2 focus-visible:outline-[#065f46]"
                      aria-label={`Lihat profil lengkap dan kontak ${school.school_name}`}
                    >
                    <div>
                      <div className="h-1 bg-gradient-to-r from-[#053b2e] via-[#065f46] to-amber-500" />
                      <div className="p-5 space-y-3.5">
                        <div className="flex items-start gap-3">
                          {school.logo_url ? (
                            <img
                              src={normalizeImageUrl(school.logo_url)}
                              alt={school.school_name}
                              className="w-10 h-10 object-contain rounded-lg border border-slate-200 bg-white p-0.5 shrink-0"
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                (e.target as HTMLElement).style.display = 'none';
                              }}
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-lg bg-slate-100 text-[#053b2e] border border-slate-200 flex items-center justify-center font-bold text-xs shrink-0">
                              {school.level || 'M'}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="text-[11px] font-mono text-slate-600 tabular-nums">
                              Jenjang {school.level} · NSM {school.nsm}
                            </div>
                            <h3 className="font-display font-bold text-base text-slate-950 group-hover:text-[#065f46] transition-colors leading-snug mt-0.5">
                              {school.school_name}
                            </h3>
                          </div>
                        </div>

                        <p className="text-xs text-slate-600 line-clamp-2 flex items-start gap-1.5 leading-relaxed">
                          <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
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

                    <div className="border-t border-slate-200 bg-[#FAFBF9] px-5 py-3 space-y-2.5 text-xs tabular-nums">
                      <div className="grid grid-cols-3 gap-2 items-center">
                        <div>
                          <div className="text-[11px] text-slate-500">Radius Zonasi</div>
                          <div className="font-semibold text-slate-950">{school.zoning_radius_km} km</div>
                        </div>
                        <div className="text-center border-x border-slate-200/80 px-1">
                          <div className="text-[11px] text-slate-500">Daya Tampung</div>
                          <div className="font-semibold text-slate-950">{totalQuota} Murid</div>
                        </div>
                        <div className="text-right">
                          <div className="text-[11px] text-slate-500">Kuota Kosong</div>
                          <div
                            className={`font-bold ${
                              isQuotaFull
                                ? 'text-rose-700'
                                : remainingQuota <= Math.max(3, Math.floor(totalQuota * 0.15)) && totalQuota > 0
                                ? 'text-amber-700'
                                : 'text-[#065f46]'
                            }`}
                          >
                            {isQuotaFull ? 'Penuh (0)' : `${remainingQuota} Kursi`}
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              isQuotaFull ? 'bg-rose-600' : 'bg-[#065f46]'
                            }`}
                            style={{ width: `${fillPercent}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-slate-600">
                          <span>Diterima: <strong className="text-slate-900">{acceptedCount}</strong> murid</span>
                          <span>Tersisa: <strong className={isQuotaFull ? 'text-rose-700' : 'text-[#065f46]'}>{remainingQuota}</strong> kursi kosong</span>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between text-[#065f46] font-semibold">
                        <span>Lihat Profil Lengkap &amp; Kontak</span>
                        <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                      </div>
                    </div>
                    </article>
                  );
                })}
              </div>

              {schools.length > 1 && (
                <div className="flex items-center justify-end gap-1.5 text-[11px] font-medium text-slate-500">
                  <span>Geser ke samping untuk melihat semua madrasah</span>
                  <ArrowRight className="w-3 h-3" />
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Official Announcements (Pure White Background) */}
      {announcements.length > 0 && (
        <section id="pengumuman" className="py-16 sm:py-20 bg-white border-b border-slate-200 scroll-mt-16">
          <div className="w-full px-4 sm:px-6 md:px-8 lg:px-10 xl:px-12 space-y-8">
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                <span className="w-8 h-1 rounded-full bg-[#065f46]" />
                <span className="w-2.5 h-1 rounded-full bg-amber-500" />
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-950">
                Pengumuman &amp; Edaran PPDB
              </h2>
              <p className="text-sm text-slate-600">
                Pemberitahuan resmi jadwal, perubahan ketentuan, dan informasi panitia penerimaan.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-5">
              {announcements.slice(0, 6).map((a) => (
                <article
                  key={a.announcement_id}
                  className="bg-[#FAFBF9] p-5 rounded-xl border border-slate-200 space-y-2.5"
                >
                  <div className="text-xs font-mono text-slate-500 tabular-nums">
                    {a.date}
                  </div>
                  <h3 className="font-display font-bold text-sm text-slate-950 leading-snug">
                    {a.title}
                  </h3>
                  <p className="text-xs text-slate-700 line-clamp-3 leading-relaxed">
                    {a.content}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* FAQ Editorial Accordion (Pure White Background) */}
      <section id="faq" className="py-16 sm:py-20 bg-white scroll-mt-16">
        <div className="w-full px-4 sm:px-6 md:px-8 lg:px-10 xl:px-12 space-y-8">
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <span className="w-8 h-1 rounded-full bg-[#065f46]" />
              <span className="w-2.5 h-1 rounded-full bg-amber-500" />
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-950">
              Pusat Bantuan
            </h2>
            <p className="text-sm text-slate-600">
              Pertanyaan yang sering diajukan mengenai proses pendaftaran dan verifikasi berkas.
            </p>
          </div>

          <div className="w-full border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden bg-white">
            {faqs.map((f, idx) => (
              <div key={f.q}>
                <button
                  type="button"
                  onClick={() => toggleFaq(idx)}
                  className={`w-full px-5 py-4 text-left font-semibold text-xs sm:text-sm flex items-center justify-between gap-4 cursor-pointer transition-colors ${
                    faqOpen === idx
                      ? 'bg-[#FAFBF9] text-[#053b2e]'
                      : 'bg-white text-slate-900 hover:bg-[#FAFBF9]'
                  }`}
                >
                  <span>{f.q}</span>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-500 transition-transform shrink-0 ${
                      faqOpen === idx ? 'rotate-180 text-[#053b2e]' : ''
                    }`}
                  />
                </button>
                {faqOpen === idx && (
                  <div className="px-5 pb-4 pt-2 text-xs sm:text-sm text-slate-700 leading-relaxed text-justify bg-[#FAFBF9] border-t border-slate-100">
                    {f.a}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Solid Authoritative Institutional Footer */}
      <footer className="bg-[#053b2e] border-t border-emerald-950 text-white py-8 mt-auto">
        <div className="w-full px-4 sm:px-6 md:px-8 lg:px-10 xl:px-12 flex flex-col md:flex-row items-center justify-between gap-5 text-xs">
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
