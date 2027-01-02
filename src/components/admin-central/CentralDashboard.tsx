import React, { useState, useMemo, useEffect } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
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
  EmeraldSummaryHero,
  PathwayBreakdownCard,
  DonutStatCard,
  RegisteredMadrasahStatsTable,
  RecentApplicantsTable,
  getApplicationDataStatusKey,
  MadrasahStatRow,
} from '../common/DashboardAnalytics';
import { useTheme } from '../../context/ThemeContext';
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

const MADRASAH_DONUT_COLORS = ['#10b981', '#0ea5e9', '#8b5cf6', '#f59e0b', '#f43f5e', '#14b8a6'];

function shortenMadrasahName(name: string): string {
  return (name || 'Madrasah')
    .replace('Madrasah Aliyah Negeri', 'MAN')
    .replace('Madrasah Aliyah Swasta', 'MAS')
    .replace('Madrasah Tsanawiyah Negeri', 'MTsN')
    .replace('Madrasah Tsanawiyah Swasta', 'MTsS')
    .replace('Madrasah Ibtidaiyah Negeri', 'MIN')
    .replace('Madrasah Ibtidaiyah Swasta', 'MIS')
    .replace('Madrasah Aliyah', 'MA')
    .replace('Madrasah Tsanawiyah', 'MTs')
    .replace('Madrasah Ibtidaiyah', 'MI')
    .trim();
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
  onDeleteApplicant,
  onRefreshData,
  activeTab: controlledActiveTab,
  onTabChange,
  configSubTab,
  onConfigSubTabChange,
  highlightRegNumber,
  onClearHighlight,
}) => {
  const { isDark } = useTheme();
  const [internalActiveTab, setInternalActiveTab] = useState<
    'overview' | 'schools' | 'admins' | 'applicants' | 'map' | 'config' | 'logs' | 'announcements'
  >('overview');

  const activeTab = controlledActiveTab || internalActiveTab;
  const handleTabSelect = (
    tab: 'overview' | 'schools' | 'admins' | 'applicants' | 'map' | 'config' | 'logs' | 'announcements'
  ) => {
    setInternalActiveTab(tab);
    if (onTabChange) {
      onTabChange(tab);
    }
  };

  // Auto-switch to applicants tab when a registration number is highlighted (e.g. from QR scan)
  useEffect(() => {
    if (highlightRegNumber && activeTab !== 'applicants') {
      handleTabSelect('applicants');
    }
  }, [highlightRegNumber, activeTab]);

  // Multi-school stats (real data only)
  const totalSchools = schools.length;
  const totalQuotaAll = useMemo(
    () =>
      schools.reduce(
        (sum, s) =>
          sum +
          (Number(s.quota_total) ||
            (Number(s.quota_zonasi) || 0) +
              (Number(s.quota_afirmasi) || 0) +
              (Number(s.quota_prestasi) || 0) +
              (Number(s.quota_mutasi) || 0)),
        0
      ),
    [schools]
  );

  const stats = useMemo(() => {
    const total = applications.length;
    const zonasi = applications.filter((a) => a.pathway === 'zonasi').length;
    const afirmasi = applications.filter((a) => a.pathway === 'afirmasi').length;
    const prestasi = applications.filter((a) => a.pathway === 'prestasi').length;
    const mutasi = applications.filter((a) => a.pathway === 'mutasi').length;

    let draft = 0;
    let unverified = 0;
    let fixNeeded = 0;
    let verified = 0;
    let rejected = 0;
    let lulus = 0;
    let male = 0;
    let female = 0;

    applications.forEach((app) => {
      const stu = students[app.registration_number];
      if (stu?.gender === 'L') male++;
      else if (stu?.gender === 'P') female++;

      if (app.final_status === 'lulus') lulus++;

      const statusKey = getApplicationDataStatusKey(app);
      if (statusKey === 'draft') draft++;
      else if (statusKey === 'menunggu') unverified++;
      else if (statusKey === 'perlu_perbaikan') fixNeeded++;
      else if (statusKey === 'terverifikasi') verified++;
      else if (statusKey === 'ditolak') rejected++;
    });

    return {
      total,
      draft,
      unverified,
      fixNeeded,
      verified,
      rejected,
      lulus,
      zonasi,
      afirmasi,
      prestasi,
      mutasi,
      male,
      female,
    };
  }, [applications, students]);

  // Registered madrasah statistics rows (real data)
  const madrasahStatsRows: MadrasahStatRow[] = useMemo(() => {
    return schools.map((sch) => {
      const schApps = applications.filter((a) => a.school_id === sch.school_id);
      let draftCount = 0;
      let unverifiedCount = 0;
      let verifiedCount = 0;
      let acceptedCount = 0;

      schApps.forEach((app) => {
        const key = getApplicationDataStatusKey(app);
        if (key === 'draft') draftCount++;
        else if (key === 'menunggu' || key === 'perlu_perbaikan') unverifiedCount++;
        else if (key === 'terverifikasi') verifiedCount++;
        if (app.final_status === 'lulus' || app.selection_status === 'lulus') acceptedCount++;
      });

      const quotaTotal =
        Number(sch.quota_total) ||
        (Number(sch.quota_zonasi) || 0) +
          (Number(sch.quota_afirmasi) || 0) +
          (Number(sch.quota_prestasi) || 0) +
          (Number(sch.quota_mutasi) || 0);

      return {
        school_id: sch.school_id,
        school_name: sch.school_name,
        level: sch.level,
        status: sch.status,
        totalApplicants: schApps.length,
        draftCount,
        unverifiedCount,
        verifiedCount,
        acceptedCount,
        quotaTotal,
      };
    });
  }, [schools, applications]);

  const madrasahDonutSegments = useMemo(() => {
    const sorted = [...madrasahStatsRows].sort((a, b) => b.totalApplicants - a.totalApplicants);
    if (sorted.length === 0) {
      return [{ label: 'Belum Ada', value: 0, color: '#10b981' }];
    }
    const top = sorted.slice(0, 4);
    const restCount = sorted.slice(4).reduce((sum, r) => sum + r.totalApplicants, 0);
    const segments = top.map((row, idx) => ({
      label: shortenMadrasahName(row.school_name),
      value: row.totalApplicants,
      color: MADRASAH_DONUT_COLORS[idx % MADRASAH_DONUT_COLORS.length],
    }));
    if (restCount > 0) {
      segments.push({
        label: 'Madrasah Lain',
        value: restCount,
        color: '#64748b',
      });
    }
    return segments;
  }, [madrasahStatsRows]);

  // Grouped chart: Pendaftar vs Daya Tampung per Madrasah
  const schoolChartData = useMemo(() => {
    return madrasahStatsRows.map((row) => ({
      name: shortenMadrasahName(row.school_name),
      Pendaftar: row.totalApplicants,
      Kuota: row.quotaTotal,
    }));
  }, [madrasahStatsRows]);

  return (
    <div className="space-y-4" id="sipma-central-dashboard">
      {/* ================= TAB 1: OVERVIEW (PURE STATISTICS, NO MENU SHORTCUTS) ================= */}
      {activeTab === 'overview' && (
        <div key="overview" className="space-y-5 animate-tab-pane">
          {/* Clean Dashboard Heading Row (Zero Shortcut Buttons) */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-1">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500 dark:text-white">
                <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                  Statistik Admin Pusat
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{totalSchools} Madrasah Terdaftar</span>
              </div>
              <h1 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-slate-900 dark:text-white leading-tight break-words">
                Rekapitulasi PPDB Se-Wilayah
              </h1>
              <p className="text-xs sm:text-[13px] text-slate-500 dark:text-white tabular-nums">
                Tahun Ajaran {settings.academic_year_label || settings.application_year || '2026/2027'} · Pemantauan jumlah pendaftar &amp; kelengkapan berkas lintas madrasah
              </p>
            </div>
          </div>

          {/* Signature Emerald Summary Hero Card (Read-Only Statistical Tiles) */}
          <EmeraldSummaryHero
            totalLabel="Total Pendaftar Se-Wilayah"
            total={stats.total}
            totalSubtext={`${totalSchools} madrasah terdaftar · Kuota ${totalQuotaAll} kursi`}
            quotaTotal={totalQuotaAll}
            verifiedCount={stats.verified}
            maleCount={stats.male}
            femaleCount={stats.female}
            tiles={[
              {
                label: 'Belum Lengkap',
                count: stats.draft,
                valueClass: 'text-slate-200',
              },
              {
                label: 'Belum Diverifikasi',
                count: stats.unverified,
                valueClass: 'text-amber-300',
              },
              {
                label: 'Perlu Revisi',
                count: stats.fixNeeded,
                valueClass: 'text-orange-300',
              },
              {
                label: 'Terverifikasi',
                count: stats.verified,
                valueClass: 'text-emerald-300',
              },
              {
                label: 'Diterima / Lulus',
                count: stats.lulus,
                valueClass: 'text-sky-300',
              },
            ]}
          />

          {/* Analytics Row: Pathway Bars (5 cols) + 3 Donut Cards (7 cols) */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
            <div className="xl:col-span-5">
              <PathwayBreakdownCard
                total={stats.total}
                items={[
                  { key: 'zonasi', label: 'Jalur Zonasi', count: stats.zonasi, barClass: 'bg-emerald-500' },
                  { key: 'prestasi', label: 'Jalur Prestasi', count: stats.prestasi, barClass: 'bg-sky-500' },
                  { key: 'afirmasi', label: 'Jalur Afirmasi / KIP', count: stats.afirmasi, barClass: 'bg-violet-500' },
                  { key: 'mutasi', label: 'Jalur Mutasi', count: stats.mutasi, barClass: 'bg-amber-400' },
                ]}
              />
            </div>

            <div className="xl:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4 items-stretch">
              <DonutStatCard
                title="Jenis Kelamin"
                subtitle="Sebaran gender pendaftar"
                segments={[
                  { label: 'Putra (L)', value: stats.male, color: '#0ea5e9' },
                  { label: 'Putri (P)', value: stats.female, color: '#f59e0b' },
                ]}
              />
              <DonutStatCard
                title="Madrasah Terdaftar"
                subtitle={`${totalSchools} madrasah · ${stats.total} siswa`}
                segments={madrasahDonutSegments}
              />
              <DonutStatCard
                title="Status Data & Verifikasi"
                subtitle="Kelengkapan berkas siswa"
                segments={[
                  { label: 'Belum Lengkap', value: stats.draft, color: '#64748b' },
                  { label: 'Belum Verifikasi', value: stats.unverified, color: '#f59e0b' },
                  { label: 'Perlu Revisi', value: stats.fixNeeded, color: '#f97316' },
                  { label: 'Terverifikasi', value: stats.verified, color: '#10b981' },
                  { label: 'Ditolak', value: stats.rejected, color: '#f43f5e' },
                ]}
              />
            </div>
          </div>

          {/* Regional Comparison Chart: Pendaftar vs Kuota per Madrasah */}
          <div className="bg-white dark:bg-[#111c2d] p-5 rounded-2xl border border-slate-200 dark:border-slate-800/80 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800/80 pb-3">
              <div>
                <h3 className="font-display text-[15px] font-bold text-slate-900 dark:text-white">
                  Perbandingan Pendaftar &amp; Daya Tampung per Madrasah
                </h3>
                <p className="text-xs text-slate-500 dark:text-white mt-0.5">
                  Distribusi jumlah calon murid terdaftar dibandingkan total kuota pada setiap madrasah se-wilayah
                </p>
              </div>
              <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums shrink-0">
                {stats.total} / {totalQuotaAll} Kursi Terisi
              </div>
            </div>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={schoolChartData} barGap={4}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke={isDark ? 'rgba(148,163,184,0.12)' : '#e2e8f0'}
                    vertical={false}
                  />
                  <XAxis
                    dataKey="name"
                    fontSize={11}
                    stroke={isDark ? '#94a3b8' : '#64748b'}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    fontSize={11}
                    stroke={isDark ? '#94a3b8' : '#64748b'}
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: isDark ? '#0e1726' : '#ffffff',
                      borderColor: isDark ? 'rgba(148,163,184,0.2)' : '#e2e8f0',
                      borderRadius: '0.75rem',
                      color: isDark ? '#f1f5f9' : '#0f172a',
                      fontSize: '12px',
                    }}
                  />
                  <Legend
                    wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }}
                  />
                  <Bar dataKey="Pendaftar" radius={[6, 6, 0, 0]} fill="#10b981" maxBarSize={38} />
                  <Bar dataKey="Kuota" radius={[6, 6, 0, 0]} fill={isDark ? '#334155' : '#cbd5e1'} maxBarSize={38} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Registered Madrasah Detailed Statistics Table */}
          <RegisteredMadrasahStatsTable rows={madrasahStatsRows} />

          {/* Recent Applicants Table (Pure Analytics & Export, No Menu Shortcuts) */}
          <RecentApplicantsTable
            applications={applications}
            students={students}
            schoolOrigins={schoolOrigins}
            schools={schools}
            showSchoolColumn={true}
            onExportExcel={onExportExcel}
            onExportCsv={onExportCsv}
          />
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
            onClearHighlight={() => {
              if (onClearHighlight) onClearHighlight();
            }}
          />
        </div>
      )}

      {/* ================= TAB 4: DISTRIBUTION MAP ================= */}
      {activeTab === 'map' && (
        <div key="map" className="bg-white dark:bg-[#111c2d] p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800/80 space-y-4 animate-tab-pane">
          <div className="border-b border-slate-100 dark:border-slate-800/80 pb-2.5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Peta Sebaran Wilayah</h3>
            <p className="text-xs text-slate-500 dark:text-white">
              Visualisasi pemetaan titik koordinat lokasi calon murid terhadap seluruh madrasah terdaftar se-wilayah.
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
