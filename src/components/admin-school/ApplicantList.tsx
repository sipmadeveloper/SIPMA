import React, { useState, useMemo, useEffect } from 'react';
import {
  Search,
  Filter,
  Eye,
  CheckCircle,
  AlertCircle,
  XCircle,
  FileSpreadsheet,
  ArrowDown,
  Printer,
  MapPin,
  Clock,
  ArrowUpDown,
  Download,
  KeyRound,
  Trash2,
  AlertTriangle,
  QrCode,
  Scan,
  User,
} from 'lucide-react';
import { normalizeImageUrl } from '../../utils/imageUrl';
import {
  Application,
  StudentProfile,
  ParentData,
  SchoolOrigin,
  AddressData,
  DocumentItem,
  School,
  PathwayType,
  VerificationStatus,
} from '../../types/sipma';
import { formatDistanceIndonesian, formatCoordinates, checkZoningCompliance } from '../../utils/geo';
import { VerificationModal } from './VerificationModal';
import { ApplicantLocationModal } from './ApplicantLocationModal';
import { ApplicantDocumentsModal } from './ApplicantDocumentsModal';
import { ApplicantDetailModal } from './ApplicantDetailModal';
import { ResetPasswordModal } from '../common/ResetPasswordModal';
import { exportApplicantsToExcel } from '../../utils/excelExport';
import { QRScannerModal } from '../common/QRScannerModal';
import { TablePagination } from '../common/TablePagination';
import { storageService } from '../../services/storageService';

interface Props {
  applications: Application[];
  students: Record<string, StudentProfile>;
  parents: Record<string, ParentData>;
  schoolOrigins: Record<string, SchoolOrigin>;
  addresses: Record<string, AddressData>;
  documents: DocumentItem[];
  school: School;
  onVerify: (regNumber: string, status: VerificationStatus, notes: string) => void;
  onViewPrint?: (regNumber: string) => void;
  onExportCsv?: () => void;
  onExportExcel?: () => void;
  onDeleteApplicant?: (regNumber: string) => void;
  highlightRegNumber?: string | null;
  onClearHighlight?: () => void;
}

export const ApplicantList: React.FC<Props> = ({
  applications,
  students,
  parents,
  schoolOrigins,
  addresses,
  documents,
  school,
  onVerify,
  onViewPrint,
  onExportCsv,
  onExportExcel,
  onDeleteApplicant,
  highlightRegNumber,
  onClearHighlight,
}) => {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [pathwayFilter, setPathwayFilter] = useState<string>('all');
  const [verificationFilter, setVerificationFilter] = useState<string>('all');
  const [selectionFilter, setSelectionFilter] = useState<'all' | 'lulus' | 'tidak_lulus' | 'menunggu'>('all');
  const [sortBy, setSortBy] = useState<'distance' | 'name' | 'date'>('distance');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(25);

  const [selectedAppForVerification, setSelectedAppForVerification] = useState<Application | null>(null);
  const [selectedAppForLocation, setSelectedAppForLocation] = useState<Application | null>(null);
  const [selectedAppForDocuments, setSelectedAppForDocuments] = useState<Application | null>(null);
  const [selectedAppForDetail, setSelectedAppForDetail] = useState<Application | null>(null);
  const [initialVerificationTab, setInitialVerificationTab] = useState<'profile' | 'location' | 'docs'>('profile');
  const [resetPasswordApp, setResetPasswordApp] = useState<Application | null>(null);
  const [appToDelete, setAppToDelete] = useState<Application | null>(null);
  const [isScannerOpen, setIsScannerOpen] = useState<boolean>(false);

  // Handle scanned registration number from QR Scanner
  const handleScanSuccess = (scannedRegNumber: string) => {
    const target = applications.find(
      (a) => a.registration_number.toLowerCase() === scannedRegNumber.toLowerCase()
    );
    if (target) {
      setPathwayFilter('all');
      setVerificationFilter('all');
      setSelectionFilter('all');
      setSearchQuery('');
      setSelectedAppForVerification(target);
      setInitialVerificationTab('profile');
    } else {
      const allApps = storageService.getApplications();
      const globalTarget = allApps.find(
        (a) => a.registration_number.toLowerCase() === scannedRegNumber.toLowerCase()
      );
      if (globalTarget) {
        setSelectedAppForVerification(globalTarget);
        setInitialVerificationTab('profile');
      } else {
        alert(`Nomor pendaftaran "${scannedRegNumber}" tidak ditemukan.`);
      }
    }
  };

  // Auto-select applicant for review when navigated from toast/banner
  useEffect(() => {
    if (highlightRegNumber) {
      const target = applications.find((a) => a.registration_number === highlightRegNumber);
      if (target) {
        setPathwayFilter('all');
        setVerificationFilter('all');
        setSelectionFilter('all');
        setSearchQuery('');
        setSelectedAppForVerification(target);
        setInitialVerificationTab('profile');
      }
    }
  }, [highlightRegNumber, applications]);

  // Export Excel Modal & Options state
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isExportDropdownOpen, setIsExportDropdownOpen] = useState(false);
  const [exportChoice, setExportChoice] = useState<'lulus' | 'all' | 'filtered'>('lulus');

  // Counts for badge & export
  const countLulus = useMemo(() => {
    return applications.filter((a) => a.final_status === 'lulus' || a.selection_status === 'lulus').length;
  }, [applications]);

  const countTotal = applications.length;

  // Filtered & Sorted Applicants
  const filteredApps = useMemo(() => {
    return applications
      .filter((app) => {
        const student = students[app.registration_number];
        const name = student?.name?.toLowerCase() || '';
        const nik = student?.nik || '';
        const nisn = student?.nisn || '';
        const reg = app.registration_number?.toLowerCase() || '';
        const q = searchQuery ? searchQuery.toLowerCase().trim() : '';

        const matchQuery = !q || name.includes(q) || nik.includes(q) || nisn.includes(q) || reg.includes(q);
        const matchPathway = pathwayFilter === 'all' || app.pathway === pathwayFilter;
        const matchVerification = verificationFilter === 'all' || app.verification_status === verificationFilter;

        const isLulus = app.final_status === 'lulus' || app.selection_status === 'lulus';
        const isTidakLulus = app.final_status === 'tidak_lulus' || app.selection_status === 'tidak_lulus';
        const isMenunggu = !isLulus && !isTidakLulus;
        const matchSelection =
          selectionFilter === 'all' ||
          (selectionFilter === 'lulus' && isLulus) ||
          (selectionFilter === 'tidak_lulus' && isTidakLulus) ||
          (selectionFilter === 'menunggu' && isMenunggu);

        return matchQuery && matchPathway && matchVerification && matchSelection;
      })
      .sort((a, b) => {
        if (sortBy === 'distance') {
          return sortOrder === 'asc' ? a.distance_km - b.distance_km : b.distance_km - a.distance_km;
        }
        if (sortBy === 'name') {
          const nameA = students[a.registration_number]?.name || '';
          const nameB = students[b.registration_number]?.name || '';
          return sortOrder === 'asc' ? nameA.localeCompare(nameB) : nameB.localeCompare(nameA);
        }
        // date
        const dateA = new Date(a.created_at).getTime();
        const dateB = new Date(b.created_at).getTime();
        return sortOrder === 'asc' ? dateA - dateB : dateB - dateA;
      });
  }, [applications, students, searchQuery, pathwayFilter, verificationFilter, selectionFilter, sortBy, sortOrder]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, pathwayFilter, verificationFilter, selectionFilter, sortBy, sortOrder]);

  const totalPages = Math.max(1, Math.ceil(filteredApps.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedApps = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredApps.slice(start, start + pageSize);
  }, [filteredApps, safePage, pageSize]);

  const handleExportPassed = () => {
    const passedApps = applications.filter((a) => a.final_status === 'lulus' || a.selection_status === 'lulus');
    exportApplicantsToExcel(
      passedApps,
      students,
      parents,
      schoolOrigins,
      addresses,
      [school],
      {
        filterType: 'lulus',
        filterLabel: 'Khusus Siswa yang Lolos (Diterima)',
        schoolName: school.school_name,
      }
    );
    setIsExportModalOpen(false);
    setIsExportDropdownOpen(false);
  };

  const handleExportAll = () => {
    exportApplicantsToExcel(
      applications,
      students,
      parents,
      schoolOrigins,
      addresses,
      [school],
      {
        filterType: 'all',
        filterLabel: 'Seluruh Pendaftar Madrasah',
        schoolName: school.school_name,
      }
    );
    setIsExportModalOpen(false);
    setIsExportDropdownOpen(false);
  };

  const handleExportCurrent = () => {
    exportApplicantsToExcel(
      filteredApps,
      students,
      parents,
      schoolOrigins,
      addresses,
      [school],
      {
        filterType: 'filtered',
        filterLabel: `Tampilan Terfilter (${selectionFilter === 'lulus' ? 'Khusus Lolos' : selectionFilter}, Jalur: ${pathwayFilter})`,
        schoolName: school.school_name,
      }
    );
    setIsExportModalOpen(false);
    setIsExportDropdownOpen(false);
  };

  const toggleSort = (field: 'distance' | 'name' | 'date') => {
    if (sortBy === field) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortBy(field);
      setSortOrder('asc');
    }
  };

  const getVerificationBadge = (status: VerificationStatus) => {
    switch (status) {
      case 'terverifikasi':
        return <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300">✓ Terverifikasi</span>;
      case 'perlu_perbaikan':
        return <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300">⏳ Perlu Perbaikan</span>;
      case 'ditolak':
        return <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 dark:bg-rose-500/15 text-rose-800 dark:text-rose-300">✕ Ditolak</span>;
      default:
        return <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-white">⏳ Menunggu</span>;
    }
  };

  return (
    <div className="space-y-4" id="sipma-applicant-list">
      {/* Search & Practical Compact Filter Toolbar */}
      <div className="bg-white dark:bg-[#111c2d] p-2 sm:p-2.5 rounded-xl border border-slate-200/90 dark:border-slate-800/80 shadow-2xs max-w-full overflow-hidden">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5 sm:gap-2 w-full min-w-0">
          {/* Search Input */}
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-slate-400 dark:text-white absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama, NIK, NISN, no. pendaftaran..."
              className="w-full pl-8 pr-7 h-8.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-lg text-xs focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 dark:text-white hover:text-slate-600 dark:hover:text-white text-xs font-bold cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto max-w-full w-full sm:w-auto shrink-0 pb-1 sm:pb-0 touch-pan-x flex-nowrap min-w-0">
            {/* Pathway filter */}
            <select
              value={pathwayFilter}
              onChange={(e) => setPathwayFilter(e.target.value)}
              aria-label="Filter Jalur Pendaftaran"
              className={`h-8.5 px-2 bg-slate-50 dark:bg-[#0e1726] border rounded-lg text-xs font-medium focus:ring-2 focus:ring-emerald-500 outline-none cursor-pointer shrink-0 whitespace-nowrap ${
                pathwayFilter !== 'all' ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-900 dark:text-emerald-200 font-bold' : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-white'
              }`}
            >
              <option value="all">Semua Jalur</option>
              <option value="zonasi">Zonasi</option>
              <option value="afirmasi">Afirmasi</option>
              <option value="prestasi">Prestasi</option>
              <option value="mutasi">Mutasi</option>
            </select>

            {/* Verification filter */}
            <select
              value={verificationFilter}
              onChange={(e) => setVerificationFilter(e.target.value)}
              aria-label="Filter Status Verifikasi"
              className={`h-8.5 px-2 bg-slate-50 dark:bg-[#0e1726] border rounded-lg text-xs font-medium focus:ring-2 focus:ring-emerald-500 outline-none cursor-pointer shrink-0 whitespace-nowrap ${
                verificationFilter !== 'all' ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-900 dark:text-emerald-200 font-bold' : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-white'
              }`}
            >
              <option value="all">Verifikasi: Semua</option>
              <option value="menunggu">Menunggu</option>
              <option value="terverifikasi">Terverifikasi</option>
              <option value="perlu_perbaikan">Perbaikan</option>
              <option value="ditolak">Ditolak</option>
            </select>

            {/* Selection status filter */}
            <select
              value={selectionFilter}
              onChange={(e) => setSelectionFilter(e.target.value as any)}
              aria-label="Filter Hasil Seleksi"
              className={`h-8.5 px-2 bg-slate-50 dark:bg-[#0e1726] border rounded-lg text-xs font-medium focus:ring-2 focus:ring-emerald-500 outline-none cursor-pointer shrink-0 whitespace-nowrap ${
                selectionFilter !== 'all' ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-900 dark:text-emerald-200 font-bold' : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-white'
              }`}
              title="Filter hasil seleksi"
            >
              <option value="all">Hasil: Semua</option>
              <option value="lulus">Lulus ({countLulus})</option>
              <option value="tidak_lulus">Tidak Lolos</option>
              <option value="menunggu">Proses</option>
            </select>

            {/* Reset Filter Button if any active */}
            {(pathwayFilter !== 'all' || verificationFilter !== 'all' || selectionFilter !== 'all' || searchQuery) && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setPathwayFilter('all');
                  setVerificationFilter('all');
                  setSelectionFilter('all');
                }}
                className="h-8.5 px-2.5 bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/25 text-rose-700 dark:text-rose-400 border border-rose-300 dark:border-rose-500/40 rounded-lg text-xs font-bold transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                title="Bersihkan Semua Filter"
              >
                Reset
              </button>
            )}

            {/* QR Code Scanner Button */}
            <button
              type="button"
              onClick={() => setIsScannerOpen(true)}
              className="h-8.5 inline-flex items-center gap-1.5 px-2.5 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs font-bold transition-all shadow-2xs cursor-pointer shrink-0 whitespace-nowrap"
              title="Pindai QR Code Bukti Pendaftaran calon murid untuk verifikasi berkas otomatis"
            >
              <QrCode className="w-3.5 h-3.5 text-emerald-300" />
              <span>Pindai QR</span>
            </button>

            {/* Tombol Aksi Unduh Excel: Cukup Gambar Icon File Excel Hijau dengan Tanda Panah Kebawah Tanpa Tulisan */}
            <button
              type="button"
              onClick={handleExportCurrent}
              className="inline-flex items-center justify-center w-8.5 h-8.5 bg-emerald-50 dark:bg-emerald-500/10 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 border border-emerald-300 dark:border-emerald-500/40 rounded-lg text-emerald-700 dark:text-emerald-400 transition-all shadow-2xs cursor-pointer shrink-0 active:scale-95"
              title="Langsung unduh data pendaftar dalam format spreadsheet Excel (.xlsx)"
              aria-label="Unduh File Excel"
            >
              <span className="relative inline-flex items-center justify-center">
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                <ArrowDown className="w-2.5 h-2.5 text-emerald-700 dark:text-emerald-400 absolute -bottom-1 -right-1 bg-white dark:bg-[#111c2d] rounded-full ring-1 ring-emerald-500 stroke-[3]" />
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Modern Data Table */}
      <div className="bg-white dark:bg-[#111c2d] rounded-2xl border border-slate-200 dark:border-slate-800/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/80 dark:bg-[#0e1726]/80 border-b border-slate-200 dark:border-slate-800/80 text-slate-600 dark:text-white font-bold uppercase tracking-wider">
                <th className="py-3.5 px-4 w-12 text-center">No</th>
                <th className="py-3.5 px-4">No. Pendaftaran</th>
                <th
                  onClick={() => toggleSort('name')}
                  className="py-3.5 px-4 cursor-pointer hover:text-slate-900 dark:text-white dark:hover:text-white select-none"
                >
                  <div className="flex items-center gap-1">
                    <span>Nama Calon Murid</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </div>
                </th>
                <th className="py-3.5 px-4">Jalur</th>
                <th
                  onClick={() => toggleSort('distance')}
                  className="py-3.5 px-4 cursor-pointer hover:text-slate-900 dark:text-white dark:hover:text-white select-none"
                >
                  <div className="flex items-center gap-1">
                    <span>Jarak Zonasi</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </div>
                </th>
                <th className="py-3.5 px-4">Status Zonasi</th>
                <th className="py-3.5 px-4">Verifikasi Berkas</th>
                <th className="py-3.5 px-4">Hasil Seleksi</th>
                <th className="py-3.5 px-4 text-center whitespace-nowrap min-w-[270px]">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredApps.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400 dark:text-white">
                    Tidak ditemukan data pendaftar yang sesuai kriteria pencarian.
                  </td>
                </tr>
              ) : (
                paginatedApps.map((app, index) => {
                  const student = students[app.registration_number];
                  const effectiveRadius = school?.zoning_radius_km || app.max_distance_km || 5.0;
                  const isZonasiCompliant = checkZoningCompliance(app.distance_km, effectiveRadius) && app.zoning_status === 'memenuhi';
                  const isHighlighted = highlightRegNumber === app.registration_number;

                  return (
                    <tr
                      key={app.application_id}
                      id={`applicant-row-${app.registration_number}`}
                      className={`transition-colors ${
                        isHighlighted
                          ? 'bg-emerald-50/90 dark:bg-emerald-500/10 ring-2 ring-emerald-500/50'
                          : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <td className="py-3.5 px-4 text-center font-mono text-slate-400 dark:text-white">
                        {(safePage - 1) * pageSize + index + 1}
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold text-slate-900 dark:text-white">
                        <div className="flex items-center gap-1.5">
                          <span>{app.registration_number}</span>
                          {isHighlighted && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-700 text-white text-[10px] font-semibold">
                              Baru
                            </span>
                          )}
                        </div>
                        {app.is_auto_rerouted && (
                          <span
                            className="inline-flex items-center gap-1 text-[10px] bg-sky-100 dark:bg-sky-500/15 text-sky-800 dark:text-sky-300 font-bold px-1.5 py-0.5 rounded mt-0.5"
                            title={app.reroute_reason || 'Pelimpahan berkas otomatis'}
                          >
                            🔄 Pelimpahan Otomatis
                          </span>
                        )}
                        {app.transferred_by_student && (
                          <span
                            className="inline-flex items-center gap-1 text-[10px] bg-indigo-100 dark:bg-indigo-500/15 text-indigo-800 dark:text-indigo-300 font-bold px-1.5 py-0.5 rounded mt-0.5"
                            title={app.reroute_reason || 'Pilihan mandiri murid setelah tertolak dari madrasah sebelumnya'}
                          >
                            ✨ Pilihan Mandiri Murid
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => setSelectedAppForDetail(app)}
                            className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-800/80 overflow-hidden shrink-0 flex items-center justify-center shadow-2xs hover:ring-2 hover:ring-emerald-500 cursor-pointer transition-all"
                            title="Klik untuk melihat Detail Profil Calon Murid (Terpisah)"
                          >
                            {student?.photo_url ? (
                              <img
                                src={normalizeImageUrl(student.photo_url)}
                                alt={student?.name || 'Calon Murid'}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <User className="w-4 h-4 text-slate-400 dark:text-white" />
                            )}
                          </button>
                          <div className="min-w-0 max-w-[180px] sm:max-w-[260px]">
                            <button
                              type="button"
                              onClick={() => setSelectedAppForDetail(app)}
                              className="font-bold text-slate-900 dark:text-white truncate hover:text-emerald-700 hover:underline cursor-pointer text-left block w-full"
                              title="Klik untuk melihat Detail Profil Calon Murid (Terpisah)"
                            >
                              {student?.name || '-'}
                            </button>
                            <div className="text-[11px] text-slate-500 dark:text-white font-mono truncate">NIK: {student?.nik || '-'}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase inline-block ${
                            app.pathway === 'zonasi'
                              ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30'
                              : app.pathway === 'afirmasi'
                              ? 'bg-purple-50 dark:bg-purple-500/10 text-purple-700 dark:text-purple-400 border border-purple-200 dark:border-purple-500/30'
                              : app.pathway === 'prestasi'
                              ? 'bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30'
                              : 'bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-500/30'
                          }`}
                        >
                          {app.pathway}
                        </span>
                        {app.pathway === 'prestasi' && app.achievement_name && (
                          <div className="text-[10px] text-amber-800 dark:text-amber-300 truncate max-w-[130px] mt-0.5" title={app.achievement_name}>
                            🏆 {app.achievement_name}
                          </div>
                        )}
                        {app.pathway === 'mutasi' && app.mutation_parent_instansi && (
                          <div className="text-[10px] text-blue-800 dark:text-blue-300 truncate max-w-[130px] mt-0.5" title={app.mutation_parent_instansi}>
                            🏢 {app.mutation_parent_instansi}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-bold text-slate-800 dark:text-white">
                        <button
                          type="button"
                          onClick={() => setSelectedAppForLocation(app)}
                          className="inline-flex items-center gap-1.5 hover:text-emerald-700 hover:underline cursor-pointer group"
                          title="Lihat Peta Titik Rumah & Zonasi Pendaftar Ini (Terpisah)"
                        >
                          <MapPin className="w-3.5 h-3.5 text-emerald-600 group-hover:scale-110 transition-transform shrink-0" />
                          <span>{formatDistanceIndonesian(app.distance_km)}</span>
                        </button>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                            isZonasiCompliant
                              ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30'
                              : 'bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-500/30'
                          }`}
                          title={`Jarak: ${formatDistanceIndonesian(app.distance_km)} | Batas Radius: ${effectiveRadius} km`}
                        >
                          {isZonasiCompliant ? '✓ Memenuhi' : '✕ Luar Radius'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">{getVerificationBadge(app.verification_status)}</td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase ${
                            app.final_status === 'lulus'
                              ? 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                              : app.final_status === 'tidak_lulus'
                              ? 'bg-rose-100 dark:bg-rose-500/15 text-rose-800 dark:text-rose-300'
                              : 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-white'
                          }`}
                        >
                          {app.final_status ? app.final_status.replace('_', ' ') : 'proses'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-center whitespace-nowrap min-w-[270px]">
                        <div className="inline-flex items-center justify-center gap-1.5 shrink-0">
                          {/* 1. Aksi Terpisah: Verifikasi Berkas */}
                          <button
                            type="button"
                            onClick={() => setSelectedAppForVerification(app)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-bold shadow-xs border border-emerald-800 transition-all active:scale-95 cursor-pointer shrink-0"
                            title="Tindakan Verifikasi Status Berkas Pendaftar (Terpisah)"
                          >
                            <CheckCircle className="w-3.5 h-3.5 text-emerald-100" />
                            <span>Verifikasi</span>
                          </button>

                          {/* 2. Aksi Terpisah: Peta Titik Rumah & Zonasi */}
                          <button
                            type="button"
                            onClick={() => setSelectedAppForLocation(app)}
                            className="w-8.5 h-8.5 flex items-center justify-center bg-emerald-50 dark:bg-emerald-500/10 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-500/40 rounded-lg transition-all active:scale-95 cursor-pointer shrink-0 shadow-2xs"
                            title="Buka Peta Lokasi Rumah & Kepatuhan Zonasi (Terpisah)"
                          >
                            <MapPin className="w-4 h-4" />
                          </button>

                          {/* 3. Aksi Terpisah: Berkas & Unduh Dokumen */}
                          <button
                            type="button"
                            onClick={() => setSelectedAppForDocuments(app)}
                            className="w-8.5 h-8.5 flex items-center justify-center bg-sky-50 dark:bg-sky-500/10 hover:bg-sky-100 dark:hover:bg-sky-500/25 text-sky-800 dark:text-sky-300 border border-sky-300 dark:border-sky-500/40 rounded-lg transition-all active:scale-95 cursor-pointer shrink-0 shadow-2xs"
                            title="Buka & Unduh Berkas Persyaratan Pendaftar (Terpisah)"
                          >
                            <Download className="w-4 h-4" />
                          </button>

                          {/* 4. Aksi Terpisah: Detail Lengkap Calon Murid */}
                          <button
                            type="button"
                            onClick={() => setSelectedAppForDetail(app)}
                            className="w-8.5 h-8.5 flex items-center justify-center bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg transition-all active:scale-95 cursor-pointer shrink-0 shadow-2xs"
                            title="Lihat Detail Lengkap Profil Calon Murid (Terpisah)"
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          {/* 5. Aksi Terpisah: Reset Password */}
                          <button
                            type="button"
                            onClick={() => setResetPasswordApp(app)}
                            className="w-8.5 h-8.5 flex items-center justify-center bg-amber-50 dark:bg-amber-500/10 hover:bg-amber-100 dark:hover:bg-amber-500/25 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40 rounded-lg transition-all active:scale-95 cursor-pointer shrink-0 shadow-2xs"
                            title="Reset Kata Sandi Akun Murid Ini (Terpisah)"
                          >
                            <KeyRound className="w-4 h-4" />
                          </button>

                          {/* 6. Aksi Terpisah: Unduh Bukti Pendaftaran Resmi */}
                          {onViewPrint && (
                            <button
                              type="button"
                              onClick={() => onViewPrint(app.registration_number)}
                              className="w-8.5 h-8.5 flex items-center justify-center bg-indigo-50 dark:bg-indigo-500/10 hover:bg-indigo-100 text-indigo-800 dark:text-indigo-300 border border-indigo-300 rounded-lg transition-all active:scale-95 cursor-pointer shrink-0 shadow-2xs"
                              title="Langsung Unduh Bukti Pendaftaran PDF (Tanpa Preview)"
                            >
                              <Download className="w-4 h-4" />
                            </button>
                          )}

                          {/* 7. Aksi Terpisah: Hapus Data Pendaftar */}
                          {onDeleteApplicant && (
                            <button
                              type="button"
                              onClick={() => setAppToDelete(app)}
                              className="w-8.5 h-8.5 flex items-center justify-center bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/25 text-rose-700 dark:text-rose-400 border border-rose-300 dark:border-rose-500/40 rounded-lg transition-all active:scale-95 cursor-pointer shrink-0 shadow-2xs"
                              title="Hapus Data Pendaftar Ini Permanen (Terpisah)"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Table Footer Pagination */}
        <TablePagination
          totalItems={filteredApps.length}
          currentPage={safePage}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel={`pendaftar (${applications.length} total)`}
        />
      </div>

      {/* Export Excel (.xlsx) Filtered Modal */}
      {isExportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200 overflow-y-auto">
          <div className="bg-white dark:bg-[#111c2d] rounded-3xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-5 sm:p-7 shadow-2xl border border-slate-200 dark:border-slate-800/80 space-y-5 animate-in zoom-in-95 duration-150 my-auto">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 flex items-center justify-center shrink-0">
                  <FileSpreadsheet className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Unduh Data Lengkap Excel (.xlsx)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-white mt-0.5">
                    Format spreadsheet resmi Microsoft Excel yang rapi & terstruktur (Bukan CSV)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsExportModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            {/* Filter selection options */}
            <div className="space-y-2.5">
              <label className="text-xs font-bold text-slate-700 dark:text-white block">
                Pilih Cakupan Data Pendaftar:
              </label>

              {/* Option 1: Khusus Siswa Lolos */}
              <div
                onClick={() => setExportChoice('lulus')}
                className={`p-3.5 rounded-2xl border-2 transition-all cursor-pointer flex items-start gap-3 ${
                  exportChoice === 'lulus'
                    ? 'border-emerald-500 bg-emerald-50/60 dark:bg-emerald-500/10 shadow-xs'
                    : 'border-slate-200 dark:border-slate-800/80 hover:border-slate-300 bg-white dark:bg-[#111c2d]'
                }`}
              >
                <input
                  type="radio"
                  name="exportChoice"
                  checked={exportChoice === 'lulus'}
                  onChange={() => setExportChoice('lulus')}
                  className="mt-1 text-emerald-600 focus:ring-emerald-500"
                />
                <div className="flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      Khusus Siswa yang Lolos (Diterima)
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 font-mono">
                      {countLulus} Siswa
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-white mt-1 leading-relaxed">
                    Hanya mengunduh berkas dan data pendaftar yang status akhirnya <strong>LULUS SELEKSI</strong> untuk kebutuhan daftar ulang & arsip siswa baru.
                  </p>
                </div>
              </div>

              {/* Option 2: Seluruh Pendaftar */}
              <div
                onClick={() => setExportChoice('all')}
                className={`p-3.5 rounded-2xl border-2 transition-all cursor-pointer flex items-start gap-3 ${
                  exportChoice === 'all'
                    ? 'border-emerald-500 bg-emerald-50/60 dark:bg-emerald-500/10 shadow-xs'
                    : 'border-slate-200 dark:border-slate-800/80 hover:border-slate-300 bg-white dark:bg-[#111c2d]'
                }`}
              >
                <input
                  type="radio"
                  name="exportChoice"
                  checked={exportChoice === 'all'}
                  onChange={() => setExportChoice('all')}
                  className="mt-1 text-emerald-600 focus:ring-emerald-500"
                />
                <div className="flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      Seluruh Pendaftar Madrasah
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-white font-mono">
                      {countTotal} Siswa
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-white mt-1 leading-relaxed">
                    Mengunduh seluruh calon murid (status lolos, tidak lolos, maupun masih dalam proses verifikasi) lengkap dengan statistik.
                  </p>
                </div>
              </div>

              {/* Option 3: Filter Tampilan Tabel */}
              <div
                onClick={() => setExportChoice('filtered')}
                className={`p-3.5 rounded-2xl border-2 transition-all cursor-pointer flex items-start gap-3 ${
                  exportChoice === 'filtered'
                    ? 'border-emerald-500 bg-emerald-50/60 dark:bg-emerald-500/10 shadow-xs'
                    : 'border-slate-200 dark:border-slate-800/80 hover:border-slate-300 bg-white dark:bg-[#111c2d]'
                }`}
              >
                <input
                  type="radio"
                  name="exportChoice"
                  checked={exportChoice === 'filtered'}
                  onChange={() => setExportChoice('filtered')}
                  className="mt-1 text-emerald-600 focus:ring-emerald-500"
                />
                <div className="flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      Sesuai Filter Tabel Saat Ini
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-500/15 text-blue-800 dark:text-blue-300 font-mono">
                      {filteredApps.length} Siswa
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-white mt-1 leading-relaxed">
                    Mengunduh data pendaftar yang sedang tampil berdasarkan filter pencarian, jalur, atau status verifikasi aktif.
                  </p>
                </div>
              </div>
            </div>

            {/* Information Notice */}
            <div className="p-3 bg-slate-50 dark:bg-[#0e1726] border border-slate-200 dark:border-slate-800/80 rounded-2xl text-[11px] text-slate-600 dark:text-white space-y-1">
              <div className="font-bold text-slate-800 dark:text-white flex items-center gap-1.5">
                <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />
                <span>Format Standar Resmi Excel (.xlsx)</span>
              </div>
              <p className="text-slate-500 dark:text-white text-[10px] leading-relaxed">
                Menyertakan 50+ data kolom lengkap (Biodata Siswa, NIK, NISN, Orang Tua/Wali, Sekolah Asal, Titik Zonasi, Jalur & Nilai Skor, Status Verifikasi, Hasil Seleksi) beserta Lembar Rekapitulasi Statistik.
              </p>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setIsExportModalOpen(false)}
                className="px-4 py-2.5 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  if (exportChoice === 'lulus') {
                    handleExportPassed();
                  } else if (exportChoice === 'all') {
                    handleExportAll();
                  } else {
                    handleExportCurrent();
                  }
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-sm"
              >
                <Download className="w-4 h-4" />
                <span>Unduh File Excel (.xlsx)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {appToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200 overflow-y-auto">
          <div className="bg-white dark:bg-[#111c2d] rounded-2xl max-w-md w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-slate-800/80 space-y-4 my-auto">
            <div className="w-12 h-12 rounded-2xl bg-rose-100 dark:bg-rose-500/15 text-rose-600 flex items-center justify-center">
              <AlertTriangle className="w-6 h-6" />
            </div>

            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Hapus Data Pendaftar?
              </h3>
              <p className="text-xs text-slate-600 dark:text-white mt-1 leading-relaxed">
                Anda akan menghapus data pendaftaran <strong>{students[appToDelete.registration_number]?.name || appToDelete.registration_number}</strong> (No: {appToDelete.registration_number}).
              </p>
              <div className="mt-3 p-3 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-xl text-xs text-rose-800 dark:text-rose-300 space-y-1">
                <p>
                  Data pendaftaran, seluruh data siswa di database, baris pada seluruh lembar <strong>Google Sheets</strong>, serta seluruh berkas dan <strong>folder data siswa di Google Drive</strong> akan <strong>dihapus permanen secara otomatis</strong>.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setAppToDelete(null)}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  if (onDeleteApplicant && appToDelete) {
                    onDeleteApplicant(appToDelete.registration_number);
                  }
                  setAppToDelete(null);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-xs"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Ya, Hapus Permanen</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetPasswordApp && (
        <ResetPasswordModal
          registrationNumber={resetPasswordApp.registration_number}
          student={students[resetPasswordApp.registration_number]}
          onClose={() => setResetPasswordApp(null)}
        />
      )}

      {/* QR Code Camera Scanner Modal */}
      <QRScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        onScanSuccess={handleScanSuccess}
        schoolId={school?.school_id}
      />

      {/* 1. Modal Terpisah: Verifikasi Berkas & Validasi Keputusan */}
      {selectedAppForVerification && (
        <VerificationModal
          application={selectedAppForVerification}
          student={students[selectedAppForVerification.registration_number]}
          parent={parents[selectedAppForVerification.registration_number]}
          schoolOrigin={schoolOrigins[selectedAppForVerification.registration_number]}
          address={addresses[selectedAppForVerification.registration_number]}
          documents={documents.filter((d) => d.registration_number === selectedAppForVerification.registration_number)}
          school={school}
          initialTab={initialVerificationTab}
          onClose={() => {
            setSelectedAppForVerification(null);
            if (onClearHighlight) onClearHighlight();
          }}
          onVerify={(status, notes) => {
            onVerify(selectedAppForVerification.registration_number, status, notes);
          }}
        />
      )}

      {/* 2. Modal Terpisah: Peta Titik Rumah & Zonasi */}
      {selectedAppForLocation && (
        <ApplicantLocationModal
          application={selectedAppForLocation}
          student={students[selectedAppForLocation.registration_number]}
          school={school}
          address={addresses[selectedAppForLocation.registration_number]}
          onClose={() => setSelectedAppForLocation(null)}
        />
      )}

      {/* 3. Modal Terpisah: Berkas & Unduhan Dokumen */}
      {selectedAppForDocuments && (
        <ApplicantDocumentsModal
          application={selectedAppForDocuments}
          student={students[selectedAppForDocuments.registration_number]}
          documents={documents}
          school={school}
          onClose={() => setSelectedAppForDocuments(null)}
        />
      )}

      {/* 4. Modal Terpisah: Detail Profil Lengkap Calon Murid */}
      {selectedAppForDetail && (
        <ApplicantDetailModal
          application={selectedAppForDetail}
          student={students[selectedAppForDetail.registration_number]}
          parent={parents[selectedAppForDetail.registration_number]}
          schoolOrigin={schoolOrigins[selectedAppForDetail.registration_number]}
          address={addresses[selectedAppForDetail.registration_number]}
          school={school}
          onClose={() => setSelectedAppForDetail(null)}
        />
      )}
    </div>
  );
};
