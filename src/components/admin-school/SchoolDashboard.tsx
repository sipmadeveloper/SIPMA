import React, { useState, useMemo, useEffect } from 'react';
import {
  Users,
  MapPin,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Clock,
  AlertCircle,
  FileSpreadsheet,
  Settings,
  Award,
  Layers,
  TrendingUp,
  User,
  UserCheck,
  Archive,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  School,
  Application,
  StudentProfile,
  ParentData,
  SchoolOrigin,
  AddressData,
  DocumentItem,
  VerificationStatus,
  User as UserType,
} from '../../types/sipma';
import { ApplicantList } from './ApplicantList';
import { SelectionManagement } from './SelectionManagement';
import { SchoolSettings } from './SchoolSettings';
import { SchoolOperatorManagement } from './SchoolOperatorManagement';
import {
  MadrasahGeometricOrnament,
  MadrasahStarEmblem,
} from '../common/MadrasahAccent';
import { DigitalArchiveManagement } from './DigitalArchiveManagement';
import { ApplicantDistributionMap } from '../map/ApplicantDistributionMap';
import { formatDistanceIndonesian } from '../../utils/geo';
import { storageService } from '../../services/storageService';
import { SchoolTab } from '../../utils/router';

interface Props {
  school: School;
  applications: Application[];
  students: Record<string, StudentProfile>;
  parents: Record<string, ParentData>;
  schoolOrigins: Record<string, SchoolOrigin>;
  addresses: Record<string, AddressData>;
  documents: DocumentItem[];
  currentUser?: UserType | null;
  onVerify: (regNumber: string, status: VerificationStatus, notes: string) => void;
  onUpdateSelection: (regNumber: string, status: 'lulus' | 'tidak_lulus' | 'menunggu') => void;
  onBulkSelection: (updates: { regNumber: string; status: 'lulus' | 'tidak_lulus' }[]) => void;
  onSaveSchool: (updatedSchool: School) => void;
  onViewPrint?: (regNumber: string) => void;
  onExportCsv?: () => void;
  onExportExcel?: () => void;
  onOpenProfile?: () => void;
  onDeleteApplicant?: (regNumber: string) => void;
  onRefreshData?: () => void;
  activeTab?: SchoolTab;
  onTabChange?: (tab: SchoolTab) => void;
  highlightRegNumber?: string | null;
  onClearHighlight?: () => void;
  archiveSubTab?: 'detection' | 'files_gallery';
}

export const SchoolDashboard: React.FC<Props> = ({
  school,
  applications,
  students,
  parents,
  schoolOrigins,
  addresses,
  documents,
  currentUser,
  onVerify,
  onUpdateSelection,
  onBulkSelection,
  onSaveSchool,
  onViewPrint,
  onExportCsv,
  onExportExcel,
  onOpenProfile,
  onDeleteApplicant,
  onRefreshData,
  activeTab: controlledTab,
  onTabChange,
  highlightRegNumber,
  onClearHighlight,
  archiveSubTab,
}) => {
  const [internalTab, setInternalTab] = useState<SchoolTab>('overview');
  const activeTab = controlledTab !== undefined ? controlledTab : internalTab;

  const setActiveTab = (tab: SchoolTab) => {
    setInternalTab(tab);
    if (onTabChange) {
      onTabChange(tab);
    }
  };

  // Auto-switch to applicants tab when a registration number is highlighted (e.g. from QR scan)
  useEffect(() => {
    if (highlightRegNumber && activeTab !== 'applicants') {
      setActiveTab('applicants');
    }
  }, [highlightRegNumber, activeTab]);

  const activeSchool: School = useMemo(() => {
    if (currentUser?.school_id) {
      const byUser = storageService.getSchoolById(currentUser.school_id);
      if (byUser) return byUser;
    }
    return (
      school || storageService.getSchools()[0] || {
        school_id: '',
        npsn: '',
        school_name: 'Madrasah',
        level: 'MI',
        status: 'active',
        address: '-',
        village: '',
        district: '',
        city: '',
        province: '',
        latitude: -6.964,
        longitude: 109.056,
        radius_zonasi_km: 1,
        zoning_radius_km: 1,
        quota_total: 0,
        quota_zonasi: 0,
        quota_afirmasi: 0,
        quota_prestasi: 0,
        quota_mutasi: 0,
      }
    );
  }, [school, currentUser?.school_id]);

  // School-specific applications (strictly only students who registered to this madrasah)
  const schoolApps = useMemo(() => {
    if (!activeSchool?.school_id) return [];
    return applications.filter((a) => a.school_id === activeSchool.school_id);
  }, [applications, activeSchool?.school_id]);

  // KPI Calculations
  const stats = useMemo(() => {
    const total = schoolApps.length;
    const zonasi = schoolApps.filter((a) => a.pathway === 'zonasi').length;
    const afirmasi = schoolApps.filter((a) => a.pathway === 'afirmasi').length;
    const prestasi = schoolApps.filter((a) => a.pathway === 'prestasi').length;
    const mutasi = schoolApps.filter((a) => a.pathway === 'mutasi').length;
    const waiting = schoolApps.filter((a) => a.verification_status === 'menunggu').length;
    const fixNeeded = schoolApps.filter((a) => a.verification_status === 'perlu_perbaikan').length;
    const verified = schoolApps.filter((a) => a.verification_status === 'terverifikasi').length;
    const lulus = schoolApps.filter((a) => a.final_status === 'lulus').length;
    const tidakLulus = schoolApps.filter((a) => a.final_status === 'tidak_lulus').length;

    return { total, zonasi, afirmasi, prestasi, mutasi, waiting, fixNeeded, verified, lulus, tidakLulus };
  }, [schoolApps]);

  // Chart Data
  const pathwayChartData = [
    { name: 'Zonasi', pendaftar: stats.zonasi, fill: '#059669' },
    { name: 'Afirmasi', pendaftar: stats.afirmasi, fill: '#9333ea' },
    { name: 'Prestasi', pendaftar: stats.prestasi, fill: '#d97706' },
    { name: 'Mutasi', pendaftar: stats.mutasi, fill: '#2563eb' },
  ];

  const statusChartData = [
    { name: 'Terverifikasi', value: stats.verified, color: '#10b981' },
    { name: 'Menunggu', value: stats.waiting, color: '#6366f1' },
    { name: 'Perlu Perbaikan', value: stats.fixNeeded, color: '#f59e0b' },
    { name: 'Lulus', value: stats.lulus, color: '#047857' },
    { name: 'Tidak Lulus', value: stats.tidakLulus, color: '#e11d48' },
  ].filter((d) => d.value > 0);

  // Operator team for this school
  const operators = useMemo(() => {
    return storageService.getSchoolOperators(activeSchool.school_id);
  }, [activeSchool.school_id]);

  // Count of documents belonging to students registered for this school
  const schoolDocsCount = useMemo(() => {
    const regSet = new Set(schoolApps.map((a) => a.registration_number));
    return documents.filter((d) => regSet.has(d.registration_number)).length;
  }, [schoolApps, documents]);

  const isOperator = currentUser?.role === 'operator_sekolah';

  const currentTabInfo = useMemo(() => {
    switch (activeTab) {
      case 'applicants':
        return { label: 'Data Pendaftar', icon: Users, count: schoolApps.length };
      case 'selection':
        return { label: 'Proses Seleksi & Kelulusan', icon: Award };
      case 'archives':
        return { label: 'Arsip Digital Dokumen', icon: Archive, count: schoolDocsCount };
      case 'operators':
        return { label: 'Tim Operator Madrasah', icon: UserCheck, count: operators.length };
      case 'map':
        return { label: 'Peta Sebaran Murid', icon: MapPin };
      case 'settings':
        return { label: 'Pengaturan & Zonasi', icon: Settings };
      default:
        return { label: 'Ringkasan & Statistik', icon: TrendingUp };
    }
  }, [activeTab, schoolApps.length, schoolDocsCount, operators.length]);

  const CurrentTabIcon = currentTabInfo.icon;

  return (
    <div className="space-y-4" id="sipma-school-dashboard">
      {/* ================= TAB 1: OVERVIEW ================= */}
      {activeTab === 'overview' && (
        <div key="overview" className="space-y-5 animate-tab-pane">
          {/* Institutional School Overview Header */}
          <div className="relative bg-[#06382b] text-white rounded-xl border border-[#04241c] w-full overflow-hidden">
            <div className="h-[3px] bg-[#eab849]" />
            <div
              className="pointer-events-none absolute inset-0 hero-emerald-ornament opacity-35"
              aria-hidden="true"
            />
            <MadrasahGeometricOrnament
              className="hidden sm:block absolute -right-10 -top-12 w-56 h-56 opacity-75"
              position="right"
            />
            <div className="relative p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#f3cd6a]">
                  <MadrasahStarEmblem className="w-3.5 h-3.5 text-[#f0c65d]" />
                  <span>Dashboard Satuan Pendidikan</span>
                </div>
                <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-white leading-tight break-words">
                  {activeSchool.school_name}
                </h1>
                <p className="text-xs text-[#d6e8e1] max-w-3xl leading-relaxed break-words">
                  Kelola data calon murid baru, verifikasi berkas persyaratan, perhitungan zonasi koordinat, dan proses seleksi penerimaan murid.
                </p>
              </div>
              {(activeSchool.npsn || activeSchool.nsm) && (
                <div className="flex flex-col sm:items-end gap-0.5 shrink-0 font-mono text-xs tabular-nums">
                  {activeSchool.npsn && (
                    <span className="text-[#f3cd6a] font-semibold">NPSN {activeSchool.npsn}</span>
                  )}
                  {activeSchool.nsm && (
                    <span className="text-[#d6e8e1] text-[11px]">NSM {activeSchool.nsm}</span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* KPI Cards Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 w-full">
            <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col justify-between min-w-0">
              <div className="text-[11px] text-slate-600 font-medium truncate">Total Pendaftar</div>
              <div className="font-display text-2xl font-bold text-slate-950 tabular-nums mt-1.5">{stats.total}</div>
              <div className="text-[11px] text-slate-600 mt-1 truncate">Semua jalur seleksi</div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col justify-between min-w-0">
              <div className="text-[11px] text-[#065f46] font-semibold truncate">Jalur Zonasi</div>
              <div className="font-display text-2xl font-bold text-slate-950 tabular-nums mt-1.5">{stats.zonasi}</div>
              <div className="text-[11px] text-slate-600 tabular-nums mt-1 truncate">Kuota {activeSchool.quota_zonasi}</div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col justify-between min-w-0">
              <div className="text-[11px] text-slate-700 font-semibold truncate">Jalur Afirmasi</div>
              <div className="font-display text-2xl font-bold text-slate-950 tabular-nums mt-1.5">{stats.afirmasi}</div>
              <div className="text-[11px] text-slate-600 tabular-nums mt-1 truncate">Kuota {activeSchool.quota_afirmasi}</div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col justify-between min-w-0">
              <div className="text-[11px] text-amber-800 font-semibold truncate">Jalur Prestasi</div>
              <div className="font-display text-2xl font-bold text-slate-950 tabular-nums mt-1.5">{stats.prestasi}</div>
              <div className="text-[11px] text-slate-600 tabular-nums mt-1 truncate">Kuota {activeSchool.quota_prestasi || 40}</div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col justify-between min-w-0">
              <div className="text-[11px] text-slate-700 font-semibold truncate">Jalur Mutasi</div>
              <div className="font-display text-2xl font-bold text-slate-950 tabular-nums mt-1.5">{stats.mutasi}</div>
              <div className="text-[11px] text-slate-600 tabular-nums mt-1 truncate">Kuota {activeSchool.quota_mutasi || 20}</div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col justify-between min-w-0">
              <div className="text-[11px] text-[#065f46] font-semibold truncate">Terverifikasi</div>
              <div className="font-display text-2xl font-bold text-slate-950 tabular-nums mt-1.5">{stats.verified}</div>
              <div className="text-[11px] text-slate-600 tabular-nums mt-1 truncate">{stats.waiting} menunggu</div>
            </div>
          </div>

          {/* Charts Row */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Bar Chart: Pendaftar per Jalur */}
            <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900">Statistik Pendaftar per Jalur</h3>
                  <p className="text-xs text-slate-600 mt-0.5">Perbandingan jumlah pendaftar pada tiap kategori</p>
                </div>
              </div>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={pathwayChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="name" fontSize={11} stroke="#64748b" axisLine={false} tickLine={false} />
                    <YAxis fontSize={11} stroke="#64748b" axisLine={false} tickLine={false} allowDecimals={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#ffffff',
                        borderColor: '#e2e8f0',
                        borderRadius: '0.5rem',
                        boxShadow: '0 4px 10px -2px rgb(0 0 0 / 0.08)',
                        fontSize: '12px',
                        color: '#0f172a',
                      }}
                    />
                    <Bar dataKey="pendaftar" radius={[6, 6, 0, 0]} fill="#065f46" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Pie Chart: Status Breakdown */}
            <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900">Distribusi Status Pendaftaran</h3>
                  <p className="text-xs text-slate-600 mt-0.5">Komposisi progres verifikasi & kelulusan</p>
                </div>
              </div>
              <div className="h-64 flex items-center justify-center">
                {statusChartData.length === 0 ? (
                  <div className="text-xs text-slate-600 font-medium">Belum ada data pendaftar</div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={statusChartData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={45}
                        outerRadius={78}
                        paddingAngle={2}
                        label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                        labelLine={false}
                        fontSize={10}
                      >
                        {statusChartData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#ffffff',
                          borderColor: '#e2e8f0',
                          borderRadius: '0.75rem',
                          boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.08)',
                          fontSize: '12px',
                          color: '#0f172a',
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 2: APPLICANTS ================= */}
      {activeTab === 'applicants' && (
        <div key="applicants" className="animate-tab-pane">
          <ApplicantList
            applications={schoolApps}
            students={students}
            parents={parents}
            schoolOrigins={schoolOrigins}
            addresses={addresses}
            documents={documents}
            school={activeSchool}
            onVerify={onVerify}
            onViewPrint={onViewPrint}
            onExportCsv={onExportCsv}
            onExportExcel={onExportExcel}
            onDeleteApplicant={onDeleteApplicant}
            highlightRegNumber={highlightRegNumber}
            onClearHighlight={onClearHighlight}
          />
        </div>
      )}

      {/* ================= TAB 3: SELECTION ================= */}
      {activeTab === 'selection' && (
        <div key="selection" className="animate-tab-pane">
          <SelectionManagement
            school={activeSchool}
            applications={schoolApps}
            students={students}
            schoolOrigins={schoolOrigins}
            parents={parents}
            addresses={addresses}
            onUpdateStatus={onUpdateSelection}
            onBulkUpdate={onBulkSelection}
          />
        </div>
      )}

      {/* ================= TAB: DIGITAL ARCHIVES ================= */}
      {activeTab === 'archives' && (
        <div key="archives" className="animate-tab-pane">
          <DigitalArchiveManagement
            school={activeSchool}
            applications={applications}
            students={students}
            parents={parents}
            documents={documents}
            currentUser={currentUser}
            onRefreshData={onRefreshData}
            initialMainTab={archiveSubTab}
          />
        </div>
      )}

      {/* ================= TAB: OPERATORS ================= */}
      {activeTab === 'operators' && (
        <div key="operators" className="animate-tab-pane">
          <SchoolOperatorManagement
            school={activeSchool}
            currentUser={currentUser}
            onRefreshData={onRefreshData}
          />
        </div>
      )}

      {/* ================= TAB 4: DISTRIBUTION MAP ================= */}
      {activeTab === 'map' && (
        <div key="map" className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4 animate-tab-pane">
          <div className="flex justify-between items-center border-b border-slate-100 pb-2.5">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Peta Sebaran Wilayah & Zonasi Madrasah
              </h3>
              <p className="text-xs text-slate-500">
                Visualisasi titik koordinat rumah calon murid relatif terhadap radius zonasi ({activeSchool.zoning_radius_km} km) {activeSchool.school_name}.
              </p>
            </div>
          </div>

          <ApplicantDistributionMap
            school={activeSchool}
            applications={schoolApps}
            students={students}
          />
        </div>
      )}

      {/* ================= TAB 5: SETTINGS ================= */}
      {activeTab === 'settings' && (
        <div key="settings" className="animate-tab-pane">
          <SchoolSettings school={activeSchool} onSave={onSaveSchool} />
        </div>
      )}
    </div>
  );
};
