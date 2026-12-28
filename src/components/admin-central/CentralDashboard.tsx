import React, { useState, useMemo, useEffect } from 'react';
import {
  Building2,
  Users,
  ShieldCheck,
  Award,
  Settings,
  History,
  Bell,
  TrendingUp,
  FileSpreadsheet,
  Layers,
  MapPin,
  User,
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
  AuditLog,
  Announcement,
  SystemSettings,
} from '../../types/sipma';
import { SchoolManagement } from './SchoolManagement';
import { SchoolAdminManagement } from './SchoolAdminManagement';
import { SystemConfig } from './SystemConfig';
import { AuditLogsView } from './AuditLogsView';
import { AnnouncementsView } from '../common/AnnouncementsView';
import { ApplicantList } from '../admin-school/ApplicantList';
import {
  MadrasahGeometricOrnament,
  MadrasahStarEmblem,
} from '../common/MadrasahAccent';
import { ApplicantDistributionMap } from '../map/ApplicantDistributionMap';

interface Props {
  schools: School[];
  applications: Application[];
  students: Record<string, StudentProfile>;
  parents: Record<string, ParentData>;
  schoolOrigins: Record<string, SchoolOrigin>;
  addresses: Record<string, AddressData>;
  documents: DocumentItem[];
  auditLogs: AuditLog[];
  announcements: Announcement[];
  settings: SystemSettings;
  onSaveSchool: (school: School) => void;
  onDeleteSchool?: (schoolId: string) => void;
  onSaveSettings: (settings: SystemSettings) => void;
  onAddAnnouncement: (announcement: Announcement) => void;
  onDeleteAnnouncement?: (id: string) => void;
  onVerify: (regNumber: string, status: any, notes: string) => void;
  onViewPrint?: (regNumber: string) => void;
  onExportCsv?: () => void;
  onExportExcel?: () => void;
  onOpenProfile?: () => void;
  onDeleteApplicant?: (regNumber: string) => void;
  onRefreshData?: () => void;
  activeTab?: 'overview' | 'schools' | 'admins' | 'applicants' | 'map' | 'config' | 'logs' | 'announcements';
  onTabChange?: (tab: 'overview' | 'schools' | 'admins' | 'applicants' | 'map' | 'config' | 'logs' | 'announcements') => void;
  configSubTab?: 'config' | 'realtime' | 'backup' | 'guide' | 'code';
  onConfigSubTabChange?: (tab: 'config' | 'realtime' | 'backup' | 'guide' | 'code') => void;
  highlightRegNumber?: string | null;
  onClearHighlight?: () => void;
}

export const CentralDashboard: React.FC<Props> = ({
  schools,
  applications,
  students,
  parents,
  schoolOrigins,
  addresses,
  documents,
  auditLogs,
  announcements,
  settings,
  onSaveSchool,
  onDeleteSchool,
  onSaveSettings,
  onAddAnnouncement,
  onDeleteAnnouncement,
  onVerify,
  onViewPrint,
  onExportCsv,
  onExportExcel,
  onOpenProfile,
  onDeleteApplicant,
  onRefreshData,
  activeTab: controlledActiveTab,
  onTabChange,
  configSubTab,
  onConfigSubTabChange,
  highlightRegNumber,
  onClearHighlight,
}) => {
  const [internalActiveTab, setInternalActiveTab] = useState<
    'overview' | 'schools' | 'admins' | 'applicants' | 'map' | 'config' | 'logs' | 'announcements'
  >('overview');

  const activeTab = controlledActiveTab || internalActiveTab;
  const handleTabSelect = (tab: 'overview' | 'schools' | 'admins' | 'applicants' | 'map' | 'config' | 'logs' | 'announcements') => {
    setInternalActiveTab(tab);
    if (onTabChange) {
      onTabChange(tab);
    }
  };

  // Active Tab Info for Section Header
  const tabInfoMap: Record<string, { label: string; icon: any; count?: number }> = {
    overview: { label: 'Ringkasan & Analitik Penerimaan', icon: TrendingUp },
    schools: { label: 'Data Satuan Pendidikan Madrasah', icon: Building2, count: schools.length },
    admins: { label: 'Manajemen Akun Admin Madrasah', icon: ShieldCheck },
    applicants: { label: 'Data Seluruh Pendaftar Murid', icon: Users, count: applications.length },
    map: { label: 'Peta Sebaran Wilayah Calon Murid', icon: MapPin },
    config: { label: 'Sinkronisasi Backend & Pengaturan', icon: Settings },
    logs: { label: 'Audit Log & Riwayat Aktivitas', icon: History, count: auditLogs.length },
    announcements: { label: 'Pengumuman Resmi Portal', icon: Bell, count: announcements.length },
  };

  const currentTabInfo = tabInfoMap[activeTab] || { label: 'Menu Utama', icon: TrendingUp };
  const CurrentTabIcon = currentTabInfo.icon;

  // Auto-switch to applicants tab when a registration number is highlighted (e.g. from QR scan)
  useEffect(() => {
    if (highlightRegNumber && activeTab !== 'applicants') {
      handleTabSelect('applicants');
    }
  }, [highlightRegNumber, activeTab]);

  // Multi-school stats
  const totalSchools = schools.length;
  const totalApps = applications.length;
  const totalVerified = applications.filter((a) => a.verification_status === 'terverifikasi').length;
  const totalLulus = applications.filter((a) => a.final_status === 'lulus').length;
  const totalZonasi = applications.filter((a) => a.pathway === 'zonasi').length;
  const totalAfirmasi = applications.filter((a) => a.pathway === 'afirmasi').length;
  const totalPrestasi = applications.filter((a) => a.pathway === 'prestasi').length;
  const totalMutasi = applications.filter((a) => a.pathway === 'mutasi').length;

  // Chart: Pendaftar per Madrasah
  const schoolChartData = useMemo(() => {
    return schools.map((sch) => {
      const count = applications.filter((a) => a.school_id === sch.school_id).length;
      return {
        name: (sch.school_name || sch.school_id || 'Madrasah')
          .replace('Madrasah Aliyah Negeri', 'MAN')
          .replace('Madrasah Tsanawiyah Negeri', 'MTsN'),
        pendaftar: count,
      };
    });
  }, [schools, applications]);

  return (
    <div className="space-y-4" id="sipma-central-dashboard">
      {/* ================= TAB 1: OVERVIEW ================= */}
      {activeTab === 'overview' && (
        <div key="overview" className="space-y-5 animate-tab-pane">
          {/* Institutional Overview Header */}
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
            <div className="relative p-5 sm:p-6 space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#f3cd6a]">
                <MadrasahStarEmblem className="w-3.5 h-3.5 text-[#f0c65d]" />
                <span>Pusat Komando Wilayah</span>
              </div>
              <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-white leading-tight break-words">
                Monitoring PPDB Madrasah Se-Wilayah
              </h1>
              <p className="text-xs text-[#d6e8e1] max-w-3xl leading-relaxed break-words">
                Rekapitulasi pendaftaran lintas satuan pendidikan, ketercapaian kuota, audit log aktivitas, dan sinkronisasi cloud.
              </p>
            </div>
          </div>

          {/* Executive KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 w-full">
            <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 flex items-start justify-between gap-3 min-w-0">
              <div className="min-w-0">
                <div className="text-xs font-medium text-slate-600 truncate">Madrasah Aktif</div>
                <div className="font-display text-2xl sm:text-3xl font-bold text-slate-950 tabular-nums mt-1.5">{totalSchools}</div>
                <div className="text-[11px] text-slate-600 mt-1 truncate">Satuan pendidikan</div>
              </div>
              <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 flex items-center justify-center shrink-0">
                <Building2 className="w-4 h-4" />
              </div>
            </div>

            <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 flex items-start justify-between gap-3 min-w-0">
              <div className="min-w-0">
                <div className="text-xs font-medium text-slate-600 truncate">Total Pendaftar</div>
                <div className="font-display text-2xl sm:text-3xl font-bold text-slate-950 tabular-nums mt-1.5">{totalApps}</div>
                <div className="text-[11px] text-slate-600 mt-1 truncate">Semua jalur seleksi</div>
              </div>
              <div className="w-9 h-9 rounded-lg bg-slate-100 text-[#065f46] border border-slate-200 flex items-center justify-center shrink-0">
                <Users className="w-4 h-4" />
              </div>
            </div>

            <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 flex items-start justify-between gap-3 min-w-0">
              <div className="min-w-0">
                <div className="text-xs font-medium text-slate-600 truncate">Terverifikasi</div>
                <div className="font-display text-2xl sm:text-3xl font-bold text-slate-950 tabular-nums mt-1.5">{totalVerified}</div>
                <div className="text-[11px] text-slate-600 mt-1 truncate">Berkas valid</div>
              </div>
              <div className="w-9 h-9 rounded-lg bg-slate-100 text-amber-700 border border-slate-200 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
            </div>

            <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 flex items-start justify-between gap-3 min-w-0">
              <div className="min-w-0">
                <div className="text-xs font-medium text-slate-600 truncate">Dinyatakan Lulus</div>
                <div className="font-display text-2xl sm:text-3xl font-bold text-[#065f46] tabular-nums mt-1.5">{totalLulus}</div>
                <div className="text-[11px] text-slate-600 mt-1 truncate">Memenuhi daya tampung</div>
              </div>
              <div className="w-9 h-9 rounded-lg bg-slate-100 text-[#065f46] border border-slate-200 flex items-center justify-center shrink-0">
                <Award className="w-4 h-4" />
              </div>
            </div>
          </div>

          {/* Regional Chart */}
          <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">Statistik Pendaftar per Satuan Madrasah</h3>
                <p className="text-xs text-slate-600 mt-0.5">Sebaran jumlah pendaftar di setiap madrasah se-wilayah</p>
              </div>
              <div className="text-xs font-semibold text-[#065f46] tabular-nums shrink-0">
                {totalApps} Total Calon Murid
              </div>
            </div>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={schoolChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="name" fontSize={11} stroke="#64748b" axisLine={false} tickLine={false} />
                  <YAxis fontSize={11} stroke="#64748b" axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      borderColor: '#e2e8f0',
                      borderRadius: '0.75rem',
                      boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.08)',
                      color: '#0f172a',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="pendaftar" radius={[8, 8, 0, 0]} fill="#047857" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 2: SCHOOLS ================= */}
      {activeTab === 'schools' && (
        <div key="schools" className="animate-tab-pane">
          <SchoolManagement schools={schools} onSaveSchool={onSaveSchool} onDeleteSchool={onDeleteSchool} />
        </div>
      )}

      {/* ================= TAB: SCHOOL ADMINS ================= */}
      {activeTab === 'admins' && (
        <div key="admins" className="animate-tab-pane">
          <SchoolAdminManagement schools={schools} onRefreshData={onRefreshData} />
        </div>
      )}

      {/* ================= TAB 3: APPLICANTS ================= */}
      {activeTab === 'applicants' && (
        <div key="applicants" className="animate-tab-pane">
          <ApplicantList
            applications={applications}
            students={students}
            parents={parents}
            schoolOrigins={schoolOrigins}
            addresses={addresses}
            documents={documents}
            school={schools[0]}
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

      {/* ================= TAB 4: DISTRIBUTION MAP ================= */}
      {activeTab === 'map' && (
        <div key="map" className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4 animate-tab-pane">
          <div className="border-b border-slate-100 pb-2.5">
            <h3 className="text-sm font-bold text-slate-900">Peta Sebaran Wilayah</h3>
            <p className="text-xs text-slate-500">
              Visualisasi pemetaan titik koordinat lokasi calon murid terhadap madrasah se-wilayah.
            </p>
          </div>

          <ApplicantDistributionMap
            school={schools[0]}
            schools={schools}
            applications={applications}
            students={students}
          />
        </div>
      )}

      {/* ================= TAB 5: GAS & SYSTEM CONFIG ================= */}
      {activeTab === 'config' && (
        <div key="config" className="animate-tab-pane">
          <SystemConfig
            settings={settings}
            onSaveSettings={onSaveSettings}
            activeSubTab={configSubTab}
            onSubTabChange={onConfigSubTabChange}
          />
        </div>
      )}

      {/* ================= TAB 6: AUDIT LOGS ================= */}
      {activeTab === 'logs' && (
        <div key="logs" className="animate-tab-pane">
          <AuditLogsView logs={auditLogs} />
        </div>
      )}

      {/* ================= TAB 7: ANNOUNCEMENTS ================= */}
      {activeTab === 'announcements' && (
        <div key="announcements" className="animate-tab-pane">
          <AnnouncementsView
            announcements={announcements}
            canManage={true}
            currentUserName="Administrator Pusat"
            onAddAnnouncement={onAddAnnouncement}
            onDeleteAnnouncement={onDeleteAnnouncement}
          />
        </div>
      )}
    </div>
  );
};
