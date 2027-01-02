import React, { useState, useMemo, useEffect } from 'react';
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
  EmeraldSummaryHero,
  PathwayBreakdownCard,
  DonutStatCard,
  RegisteredMadrasahStatsTable,
  RecentApplicantsTable,
  getApplicationDataStatusKey,
  MadrasahStatRow,
} from '../common/DashboardAnalytics';
import { DigitalArchiveManagement } from './DigitalArchiveManagement';
import { ApplicantDistributionMap } from '../map/ApplicantDistributionMap';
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

  const allSchools = useMemo(() => {
    const list = storageService.getSchools();
    if (list.length > 0) return list;
    return school ? [school] : [];
  }, [school]);

  const activeSchool: School = useMemo(() => {
    if (currentUser?.school_id) {
      const byUser = storageService.getSchoolById(currentUser.school_id);
      if (byUser) return byUser;
    }
    return (
      school ||
      allSchools[0] || {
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
  }, [school, currentUser?.school_id, allSchools]);

  // School-specific applications (strictly only students who registered to this madrasah)
  const schoolApps = useMemo(() => {
    if (!activeSchool?.school_id) return [];
    return applications.filter((a) => a.school_id === activeSchool.school_id);
  }, [applications, activeSchool?.school_id]);

  // KPI & Data Completeness Calculations (real data only)
  const stats = useMemo(() => {
    const total = schoolApps.length;
    const zonasi = schoolApps.filter((a) => a.pathway === 'zonasi').length;
    const afirmasi = schoolApps.filter((a) => a.pathway === 'afirmasi').length;
    const prestasi = schoolApps.filter((a) => a.pathway === 'prestasi').length;
    const mutasi = schoolApps.filter((a) => a.pathway === 'mutasi').length;

    let draft = 0;
    let unverified = 0;
    let fixNeeded = 0;
    let verified = 0;
    let rejected = 0;
    let lulus = 0;
    let male = 0;
    let female = 0;

    schoolApps.forEach((app) => {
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
      zonasi,
      afirmasi,
      prestasi,
      mutasi,
      draft,
      unverified,
      fixNeeded,
      verified,
      rejected,
      lulus,
      male,
      female,
    };
  }, [schoolApps, students]);

  // Registered madrasah statistics across all registered schools
  const madrasahStatsRows: MadrasahStatRow[] = useMemo(() => {
    return allSchools.map((sch) => {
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
  }, [allSchools, applications]);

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

  const schoolQuotaTotal =
    Number(activeSchool.quota_total) ||
    (Number(activeSchool.quota_zonasi) || 0) +
      (Number(activeSchool.quota_afirmasi) || 0) +
      (Number(activeSchool.quota_prestasi) || 0) +
      (Number(activeSchool.quota_mutasi) || 0);

  const yearLabel = useMemo(() => {
    return storageService.getSettings()?.academic_year_label || '2026/2027';
  }, []);

  return (
    <div className="space-y-4" id="sipma-school-dashboard">
      {/* ================= TAB 1: OVERVIEW (PURE STATISTICS, NO MENU SHORTCUTS) ================= */}
      {activeTab === 'overview' && (
        <div key="overview" className="space-y-5 animate-tab-pane">
          {/* Clean Dashboard Heading Row (Zero Shortcut Buttons) */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-1">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500 dark:text-white">
                <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                  Statistik Panitia PPDB
                </span>
                <span aria-hidden="true">·</span>
                <span>Status Pendaftaran: {activeSchool.status === 'active' ? 'Dibuka' : 'Ditutup'}</span>
              </div>
              <h1 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-slate-900 dark:text-white leading-tight break-words">
                {activeSchool.school_name}
              </h1>
              <p className="text-xs sm:text-[13px] text-slate-500 dark:text-white tabular-nums">
                Tahun Ajaran {yearLabel}
                {activeSchool.level ? ` · Jenjang ${activeSchool.level}` : ''}
                {activeSchool.nsm ? ` · NSM ${activeSchool.nsm}` : activeSchool.npsn ? ` · NPSN ${activeSchool.npsn}` : ''}
              </p>
            </div>
          </div>

          {/* Signature Emerald Summary Hero Card (Read-Only Statistical Tiles) */}
          <EmeraldSummaryHero
            totalLabel="Total Pendaftar Madrasah"
            total={stats.total}
            totalSubtext={`Calon murid · Daya tampung ${schoolQuotaTotal} kursi`}
            quotaTotal={schoolQuotaTotal}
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
                  {
                    key: 'zonasi',
                    label: 'Jalur Zonasi',
                    count: stats.zonasi,
                    quota: Number(activeSchool.quota_zonasi) || 0,
                    barClass: 'bg-emerald-500',
                  },
                  {
                    key: 'prestasi',
                    label: 'Jalur Prestasi',
                    count: stats.prestasi,
                    quota: Number(activeSchool.quota_prestasi) || 0,
                    barClass: 'bg-sky-500',
                  },
                  {
                    key: 'afirmasi',
                    label: 'Jalur Afirmasi / KIP',
                    count: stats.afirmasi,
                    quota: Number(activeSchool.quota_afirmasi) || 0,
                    barClass: 'bg-violet-500',
                  },
                  {
                    key: 'mutasi',
                    label: 'Jalur Mutasi',
                    count: stats.mutasi,
                    quota: Number(activeSchool.quota_mutasi) || 0,
                    barClass: 'bg-amber-400',
                  },
                ]}
              />
            </div>

            <div className="xl:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4 items-stretch">
              <DonutStatCard
                title="Jenis Kelamin"
                subtitle="Pendaftar madrasah ini"
                segments={[
                  { label: 'Putra (L)', value: stats.male, color: '#0ea5e9' },
                  { label: 'Putri (P)', value: stats.female, color: '#f59e0b' },
                ]}
              />
              <DonutStatCard
                title="Madrasah Terdaftar"
                subtitle={`${allSchools.length} madrasah · ${applications.length} siswa`}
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

          {/* Detailed Registered Madrasah Statistics Table */}
          <RegisteredMadrasahStatsTable
            rows={madrasahStatsRows}
            highlightSchoolId={activeSchool.school_id}
          />

          {/* Recent Applicants Table (Pure Analytics & Export, No Menu Shortcuts) */}
          <RecentApplicantsTable
            applications={schoolApps}
            students={students}
            schoolOrigins={schoolOrigins}
            onExportExcel={onExportExcel}
            onExportCsv={onExportCsv}
          />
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
            onClearHighlight={() => {
              if (onClearHighlight) onClearHighlight();
            }}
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
        <div key="map" className="bg-white dark:bg-[#111c2d] p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800/80 space-y-4 animate-tab-pane">
          <div className="flex justify-between items-center border-b border-slate-100 dark:border-slate-800/80 pb-2.5">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Peta Sebaran Wilayah &amp; Zonasi Madrasah
              </h3>
              <p className="text-xs text-slate-500 dark:text-white">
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
