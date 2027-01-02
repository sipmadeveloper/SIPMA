import React, { useMemo, useState } from 'react';
import { Download, Search, Users, Building2 } from 'lucide-react';
import {
  Application,
  StudentProfile,
  SchoolOrigin,
  School,
} from '../../types/sipma';
import { MadrasahGeometricOrnament } from './MadrasahAccent';

export interface SummaryTileItem {
  label: string;
  count: number;
  subtext?: string;
  valueClass: string;
}

interface EmeraldSummaryHeroProps {
  totalLabel?: string;
  total: number;
  totalSubtext: string;
  quotaTotal?: number;
  verifiedCount: number;
  maleCount: number;
  femaleCount: number;
  tiles: SummaryTileItem[];
}

export const EmeraldSummaryHero: React.FC<EmeraldSummaryHeroProps> = ({
  totalLabel = 'Total Pendaftar',
  total,
  totalSubtext,
  quotaTotal = 0,
  verifiedCount,
  maleCount,
  femaleCount,
  tiles,
}) => {
  const verifiedPct = total > 0 ? Math.round((verifiedCount / total) * 100) : 0;
  const quotaPct = quotaTotal > 0 ? Math.min(100, Math.round((total / quotaTotal) * 100)) : 0;
  const genderTotal = maleCount + femaleCount;
  const malePct = genderTotal > 0 ? (maleCount / genderTotal) * 100 : 0;
  const femalePct = genderTotal > 0 ? (femaleCount / genderTotal) * 100 : 0;

  const ringSize = 72;
  const strokeWidth = 6.5;
  const radius = (ringSize - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (verifiedPct / 100) * circumference;

  return (
    <section
      className="relative overflow-hidden rounded-2xl border border-emerald-800/40 dark:border-emerald-500/20 bg-gradient-to-br from-[#065742] via-[#054436] to-[#042d2b] dark:from-[#0a4635] dark:via-[#07332b] dark:to-[#062228] p-5 sm:p-6 lg:p-7 text-white"
      aria-label="Ringkasan Statistik Penerimaan"
    >
      {/* Subtle architectural geometric Madrasah linework */}
      <MadrasahGeometricOrnament
        className="hidden sm:block absolute -right-12 -top-14 w-64 h-64 opacity-45"
        position="right"
      />
      {/* Bounded gold top hairline accent */}
      <div
        className="pointer-events-none absolute top-0 left-6 right-6 h-[2px] bg-gradient-to-r from-transparent via-[#eab849]/75 to-transparent"
        aria-hidden="true"
      />

      <div className="relative grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center">
        {/* Total Pendaftar + Quota Fill */}
        <div className="lg:col-span-3 min-w-0 lg:border-r lg:border-white/12 lg:pr-6">
          <div className="text-xs font-medium text-emerald-100/85">
            {totalLabel}
          </div>
          <div className="font-display text-4xl sm:text-[44px] font-bold leading-none tracking-tight text-white tabular-nums mt-2">
            {total}
          </div>
          <div className="text-xs text-emerald-100/80 mt-2 tabular-nums">
            {totalSubtext}
          </div>
          {quotaTotal > 0 && (
            <div className="mt-3 space-y-1">
              <div className="flex items-center justify-between text-[11px] text-emerald-100/75 tabular-nums">
                <span>Keterisian Kuota</span>
                <span className="font-semibold text-[#f3cd6a]">{quotaPct}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#eab849] to-emerald-300 transition-[width] duration-300"
                  style={{ width: `${quotaPct}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Circular Progress Ring + Terverifikasi */}
        <div className="lg:col-span-4 flex items-center gap-4 min-w-0 lg:border-r lg:border-white/12 lg:pr-6">
          <div className="relative shrink-0" style={{ width: ringSize, height: ringSize }}>
            <svg width={ringSize} height={ringSize} className="-rotate-90">
              <circle
                cx={ringSize / 2}
                cy={ringSize / 2}
                r={radius}
                fill="none"
                stroke="rgba(255,255,255,0.16)"
                strokeWidth={strokeWidth}
              />
              <circle
                cx={ringSize / 2}
                cy={ringSize / 2}
                r={radius}
                fill="none"
                stroke="#34d399"
                strokeWidth={strokeWidth}
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className="transition-[stroke-dashoffset] duration-300"
              />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center text-sm font-bold text-white tabular-nums">
              {verifiedPct}%
            </div>
          </div>

          <div className="min-w-0">
            <div className="text-xs font-medium text-emerald-100/85">
              Berkas Terverifikasi
            </div>
            <div className="font-display text-3xl sm:text-[34px] font-bold leading-tight text-white tabular-nums mt-0.5">
              {verifiedCount}
            </div>
            <div className="text-xs text-emerald-100/75 tabular-nums">
              {total > 0 ? `${verifiedCount} dari ${total} pendaftar valid` : 'Belum ada berkas masuk'}
            </div>
          </div>
        </div>

        {/* Putra (L) & Putri (P) horizontal bars */}
        <div className="lg:col-span-5 grid grid-cols-2 gap-5 min-w-0">
          <div className="min-w-0">
            <div className="flex items-center justify-between gap-2 text-xs font-medium">
              <span className="text-sky-200 truncate">Putra (L)</span>
              <span className="text-emerald-100/80 font-mono tabular-nums">
                {malePct.toFixed(1)}%
              </span>
            </div>
            <div className="font-display text-2xl sm:text-3xl font-bold text-white tabular-nums mt-1">
              {maleCount}
            </div>
            <div className="mt-2.5 h-2 w-full rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-sky-400 to-cyan-300 transition-[width] duration-300"
                style={{ width: `${Math.min(100, Math.max(0, malePct))}%` }}
              />
            </div>
          </div>

          <div className="min-w-0">
            <div className="flex items-center justify-between gap-2 text-xs font-medium">
              <span className="text-amber-200 truncate">Putri (P)</span>
              <span className="text-emerald-100/80 font-mono tabular-nums">
                {femalePct.toFixed(1)}%
              </span>
            </div>
            <div className="font-display text-2xl sm:text-3xl font-bold text-white tabular-nums mt-1">
              {femaleCount}
            </div>
            <div className="mt-2.5 h-2 w-full rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-300 to-rose-400 transition-[width] duration-300"
                style={{ width: `${Math.min(100, Math.max(0, femalePct))}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Bottom 5 read-only statistical breakdown tiles (zero menu shortcuts) */}
      <div className="relative mt-6 pt-5 border-t border-white/12 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {tiles.map((tile) => (
          <div
            key={tile.label}
            className="flex flex-col justify-between gap-1.5 px-4 py-3 rounded-xl bg-black/20 border border-white/10 min-w-0"
          >
            <span className="text-[11px] font-medium text-emerald-50/85 leading-snug truncate">
              {tile.label}
            </span>
            <div className="flex items-baseline justify-between gap-2">
              <span className={`font-display text-xl sm:text-2xl font-bold leading-none tabular-nums ${tile.valueClass}`}>
                {tile.count}
              </span>
              {tile.subtext && (
                <span className="text-[11px] text-emerald-100/65 font-mono tabular-nums shrink-0">
                  {tile.subtext}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};

export interface PathwayBarItem {
  key: string;
  label: string;
  count: number;
  quota?: number;
  barClass: string;
}

interface PathwayBreakdownCardProps {
  title?: string;
  subtitle?: string;
  items: PathwayBarItem[];
  total: number;
}

export const PathwayBreakdownCard: React.FC<PathwayBreakdownCardProps> = ({
  title = 'Sebaran Jalur Pendaftaran',
  subtitle = 'Diurutkan dari jalur dengan jumlah peminat tertinggi',
  items,
  total,
}) => {
  const sorted = useMemo(
    () => [...items].sort((a, b) => b.count - a.count),
    [items]
  );

  return (
    <div className="bg-white dark:bg-[#111c2d] border border-slate-200 dark:border-slate-800/80 rounded-2xl p-5 flex flex-col justify-between h-full">
      <div className="border-b border-slate-100 dark:border-slate-800/80 pb-3">
        <h3 className="font-display text-[15px] font-bold text-slate-900 dark:text-white leading-tight">
          {title}
        </h3>
        <p className="text-xs text-slate-500 dark:text-white mt-1">
          {subtitle}
        </p>
      </div>

      <div className="mt-4 space-y-4 flex-1 flex flex-col justify-center">
        {sorted.map((item, idx) => {
          const pct = total > 0 ? (item.count / total) * 100 : 0;
          return (
            <div key={item.key} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-800 dark:text-white truncate">
                  <span className="text-slate-400 dark:text-white font-mono mr-1.5 tabular-nums">
                    0{idx + 1}.
                  </span>
                  {item.label}
                </span>
                <span className="font-mono tabular-nums text-slate-600 dark:text-white shrink-0">
                  <strong className="text-slate-900 dark:text-white font-bold">{item.count}</strong>
                  {typeof item.quota === 'number' && item.quota > 0 ? (
                    <span className="text-slate-400 dark:text-white"> / {item.quota}</span>
                  ) : null}{' '}
                  <span className="text-slate-400 dark:text-white">({pct.toFixed(1)}%)</span>
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800/90 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-[width] duration-300 ${item.barClass}`}
                  style={{ width: `${item.count > 0 ? Math.max(4, Math.min(100, pct)) : 0}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export interface DonutSegment {
  label: string;
  value: number;
  color: string;
}

interface DonutStatCardProps {
  title: string;
  subtitle?: string;
  segments: DonutSegment[];
}

export const DonutStatCard: React.FC<DonutStatCardProps> = ({
  title,
  subtitle,
  segments,
}) => {
  const [hoveredLabel, setHoveredLabel] = useState<string | null>(null);
  const total = segments.reduce((sum, seg) => sum + seg.value, 0);

  const activeSeg = useMemo(() => {
    if (hoveredLabel) {
      return segments.find((s) => s.label === hoveredLabel) || null;
    }
    if (total === 0) return null;
    return [...segments].sort((a, b) => b.value - a.value)[0];
  }, [segments, total, hoveredLabel]);

  const size = 112;
  const strokeWidth = 12;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;

  return (
    <div className="bg-white dark:bg-[#111c2d] border border-slate-200 dark:border-slate-800/80 rounded-2xl p-4 sm:p-5 flex flex-col justify-between h-full">
      <div className="text-center">
        <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white leading-snug">
          {title}
        </h4>
        {subtitle && (
          <p className="text-[11px] text-slate-500 dark:text-white mt-0.5 truncate">
            {subtitle}
          </p>
        )}
      </div>

      <div className="relative my-4 mx-auto shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="currentColor"
            className="text-slate-100 dark:text-slate-800/90"
            strokeWidth={strokeWidth}
          />
          {total > 0 &&
            segments
              .filter((s) => s.value > 0)
              .map((seg) => {
                const segLength = (seg.value / total) * circumference;
                const dashArray = `${Math.max(0, segLength - 2)} ${circumference}`;
                const dashOffset = -cumulativeOffset;
                cumulativeOffset += segLength;
                const isDimmed = hoveredLabel !== null && hoveredLabel !== seg.label;
                return (
                  <circle
                    key={seg.label}
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth={strokeWidth}
                    strokeLinecap="butt"
                    strokeDasharray={dashArray}
                    strokeDashoffset={dashOffset}
                    opacity={isDimmed ? 0.35 : 1}
                    className="transition-opacity duration-150 cursor-pointer"
                    onMouseEnter={() => setHoveredLabel(seg.label)}
                    onMouseLeave={() => setHoveredLabel(null)}
                  />
                );
              })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2 pointer-events-none">
          <span className="font-display text-xl font-bold text-slate-900 dark:text-white leading-none tabular-nums">
            {activeSeg && total > 0 ? `${Math.round((activeSeg.value / total) * 100)}%` : '0%'}
          </span>
          <span className="text-[10px] font-medium text-slate-500 dark:text-white mt-1 truncate max-w-[74px]">
            {activeSeg ? activeSeg.label : 'Kosong'}
          </span>
        </div>
      </div>

      <div className="w-full space-y-1.5 text-xs">
        {segments.map((seg) => {
          const pct = total > 0 ? Math.round((seg.value / total) * 100) : 0;
          const isActive = hoveredLabel === seg.label;
          return (
            <div
              key={seg.label}
              onMouseEnter={() => setHoveredLabel(seg.label)}
              onMouseLeave={() => setHoveredLabel(null)}
              className={`flex items-center justify-between gap-2 px-1.5 py-0.5 rounded-md transition-colors ${
                isActive ? 'bg-slate-100 dark:bg-slate-800/70' : ''
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: seg.color }}
                  aria-hidden="true"
                />
                <span className="text-slate-700 dark:text-white truncate" title={seg.label}>
                  {seg.label}
                </span>
              </div>
              <span className="font-mono tabular-nums text-slate-900 dark:text-white font-semibold shrink-0">
                {seg.value}
                <span className="text-slate-400 dark:text-white font-normal text-[11px] ml-1">
                  ({pct}%)
                </span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export interface MadrasahStatRow {
  school_id: string;
  school_name: string;
  level: string;
  status: string;
  totalApplicants: number;
  draftCount: number;
  unverifiedCount: number;
  verifiedCount: number;
  acceptedCount: number;
  quotaTotal: number;
}

interface RegisteredMadrasahStatsTableProps {
  title?: string;
  subtitle?: string;
  rows: MadrasahStatRow[];
  highlightSchoolId?: string;
}

export const RegisteredMadrasahStatsTable: React.FC<RegisteredMadrasahStatsTableProps> = ({
  title = 'Statistik Madrasah Terdaftar & Jumlah Pendaftar',
  subtitle = 'Rekapitulasi jumlah calon murid terdaftar, kelengkapan data, dan keterisian daya tampung setiap madrasah',
  rows,
  highlightSchoolId,
}) => {
  const sortedRows = useMemo(
    () => [...rows].sort((a, b) => b.totalApplicants - a.totalApplicants),
    [rows]
  );

  const totals = useMemo(
    () =>
      rows.reduce(
        (acc, r) => ({
          applicants: acc.applicants + r.totalApplicants,
          draft: acc.draft + r.draftCount,
          unverified: acc.unverified + r.unverifiedCount,
          verified: acc.verified + r.verifiedCount,
          accepted: acc.accepted + r.acceptedCount,
          quota: acc.quota + r.quotaTotal,
        }),
        { applicants: 0, draft: 0, unverified: 0, verified: 0, accepted: 0, quota: 0 }
      ),
    [rows]
  );

  return (
    <section className="bg-white dark:bg-[#111c2d] border border-slate-200 dark:border-slate-800/80 rounded-2xl overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-[15px] font-bold text-slate-900 dark:text-white">
            {title}
          </h3>
          <p className="text-xs text-slate-500 dark:text-white mt-0.5">
            {subtitle}
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-white tabular-nums shrink-0">
          <span>
            <strong className="text-slate-900 dark:text-white font-semibold">{rows.length}</strong> Madrasah
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="text-emerald-700 dark:text-emerald-400 font-semibold">{totals.applicants}</strong> Pendaftar
          </span>
        </div>
      </div>

      {sortedRows.length === 0 ? (
        <div className="px-6 py-10 text-center">
          <Building2 className="w-8 h-8 text-slate-300 dark:text-white mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-700 dark:text-white">
            Belum ada madrasah terdaftar
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800/80 bg-slate-50/70 dark:bg-[#0e1726]/70 text-slate-500 dark:text-white font-semibold">
                <th className="py-2.5 px-4 whitespace-nowrap">Madrasah Terdaftar</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Pendaftar</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Belum Lengkap</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Belum Verifikasi</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Terverifikasi</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Diterima</th>
                <th className="py-2.5 px-4 min-w-[160px] whitespace-nowrap">Keterisian Kuota</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {sortedRows.map((row) => {
                const fillPct = row.quotaTotal > 0 ? Math.min(100, Math.round((row.totalApplicants / row.quotaTotal) * 100)) : 0;
                const isHighlighted = highlightSchoolId && row.school_id === highlightSchoolId;
                return (
                  <tr
                    key={row.school_id}
                    className={`transition-colors ${
                      isHighlighted
                        ? 'bg-emerald-50/70 dark:bg-emerald-500/10'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/35'
                    }`}
                  >
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900 dark:text-white leading-snug">
                        {row.school_name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-white mt-0.5 flex items-center gap-1.5">
                        <span>Jenjang {row.level || '-'}</span>
                        <span aria-hidden="true">·</span>
                        <span className={row.status === 'active' ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-white'}>
                          {row.status === 'active' ? 'Pendaftaran Dibuka' : 'Ditutup'}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                      {row.totalApplicants}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-slate-600 dark:text-white tabular-nums whitespace-nowrap">
                      {row.draftCount}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-amber-700 dark:text-amber-300 tabular-nums whitespace-nowrap">
                      {row.unverifiedCount}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                      {row.verifiedCount}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-sky-700 dark:text-sky-400 tabular-nums whitespace-nowrap">
                      {row.acceptedCount}
                    </td>
                    <td className="py-3 px-4">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-600 dark:text-white">
                          <span>
                            {row.totalApplicants} / {row.quotaTotal}
                          </span>
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {fillPct}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800/90 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-[width] duration-300 ${
                              fillPct >= 100 ? 'bg-rose-500' : 'bg-emerald-500'
                            }`}
                            style={{ width: `${row.totalApplicants > 0 ? Math.max(3, fillPct) : 0}%` }}
                          />
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0e1726]/80 font-semibold text-slate-900 dark:text-white">
                <td className="py-2.5 px-4">Total Keseluruhan</td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums">{totals.applicants}</td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums">{totals.draft}</td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-700 dark:text-amber-300">{totals.unverified}</td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{totals.verified}</td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-sky-700 dark:text-sky-400">{totals.accepted}</td>
                <td className="py-2.5 px-4 font-mono tabular-nums text-xs">
                  {totals.applicants} / {totals.quota} ({totals.quota > 0 ? Math.round((totals.applicants / totals.quota) * 100) : 0}%)
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
};

interface RecentApplicantsTableProps {
  title?: string;
  applications: Application[];
  students: Record<string, StudentProfile>;
  schoolOrigins: Record<string, SchoolOrigin>;
  schools?: School[];
  showSchoolColumn?: boolean;
  onExportExcel?: () => void;
  onExportCsv?: () => void;
}

export function getApplicationDataStatusKey(app: Application): 'draft' | 'menunggu' | 'perlu_perbaikan' | 'terverifikasi' | 'ditolak' {
  if (app.verification_status === 'ditolak' || app.final_status === 'ditolak') return 'ditolak';
  if (app.verification_status === 'perlu_perbaikan' || app.final_status === 'perlu_perbaikan') return 'perlu_perbaikan';
  if (app.verification_status === 'terverifikasi' || app.final_status === 'terverifikasi' || app.final_status === 'lulus') return 'terverifikasi';
  if (app.final_status === 'draft') return 'draft';
  return 'menunggu';
}

const DATA_STATUS_META: Record<ReturnType<typeof getApplicationDataStatusKey>, { label: string; className: string }> = {
  draft: {
    label: 'Belum Lengkap',
    className: 'text-slate-600 dark:text-white',
  },
  menunggu: {
    label: 'Belum Diverifikasi',
    className: 'text-amber-700 dark:text-amber-300',
  },
  perlu_perbaikan: {
    label: 'Perlu Revisi',
    className: 'text-orange-700 dark:text-orange-300',
  },
  terverifikasi: {
    label: 'Terverifikasi',
    className: 'text-emerald-700 dark:text-emerald-400',
  },
  ditolak: {
    label: 'Ditolak',
    className: 'text-rose-700 dark:text-rose-400',
  },
};

export const RecentApplicantsTable: React.FC<RecentApplicantsTableProps> = ({
  title = 'Daftar Pendaftar Terbaru',
  applications,
  students,
  schoolOrigins,
  schools = [],
  showSchoolColumn = false,
  onExportExcel,
  onExportCsv,
}) => {
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const schoolMap = useMemo(() => {
    const map: Record<string, string> = {};
    schools.forEach((s) => {
      map[s.school_id] = s.school_name;
    });
    return map;
  }, [schools]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...applications]
      .sort((a, b) => {
        const ta = new Date(a.updated_at || a.created_at || 0).getTime();
        const tb = new Date(b.updated_at || b.created_at || 0).getTime();
        return tb - ta;
      })
      .filter((app) => {
        if (statusFilter !== 'all' && getApplicationDataStatusKey(app) !== statusFilter) {
          return false;
        }
        if (!q) return true;
        const stu = students[app.registration_number];
        const hay = [
          app.registration_number,
          stu?.name,
          stu?.nisn,
          stu?.nik,
          schoolMap[app.school_id],
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 10);
  }, [applications, students, schoolMap, statusFilter, searchQuery]);

  return (
    <section className="bg-white dark:bg-[#111c2d] border border-slate-200 dark:border-slate-800/80 rounded-2xl overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h3 className="font-display text-[15px] font-bold text-slate-900 dark:text-white whitespace-nowrap">
            {title}
          </h3>
          {onExportExcel && (
            <button
              type="button"
              onClick={onExportExcel}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Excel</span>
            </button>
          )}
          {onExportCsv && (
            <button
              type="button"
              onClick={onExportCsv}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 text-sky-700 dark:text-sky-400 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          )}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter status data pendaftar"
            className="h-9 px-3 rounded-lg bg-slate-50 dark:bg-[#0b1220] border border-slate-200 dark:border-slate-700/80 text-xs font-medium text-slate-700 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40 cursor-pointer"
          >
            <option value="all">Semua Status Data</option>
            <option value="draft">Belum Lengkap</option>
            <option value="menunggu">Belum Diverifikasi</option>
            <option value="perlu_perbaikan">Perlu Revisi</option>
            <option value="terverifikasi">Terverifikasi</option>
            <option value="ditolak">Ditolak</option>
          </select>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 dark:text-white absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama / No. Daftar / NISN..."
              className="h-9 w-full sm:w-60 pl-8 pr-3 rounded-lg bg-slate-50 dark:bg-[#0b1220] border border-slate-200 dark:border-slate-700/80 text-xs text-slate-800 dark:text-white placeholder:text-slate-400 dark:placeholder:text-white/70 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="px-6 py-10 text-center">
          <Users className="w-8 h-8 text-slate-300 dark:text-white mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-700 dark:text-white">
            {applications.length === 0 ? 'Belum ada data pendaftar' : 'Tidak ada pendaftar sesuai filter'}
          </p>
          <p className="text-xs text-slate-500 dark:text-white mt-1">
            {applications.length === 0
              ? 'Pendaftar baru yang mengisi formulir akan tampil otomatis di sini.'
              : 'Ubah kata kunci pencarian atau pilih status data lainnya.'}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800/80 bg-slate-50/70 dark:bg-[#0e1726]/70 text-slate-500 dark:text-white font-semibold">
                <th className="py-2.5 px-4 whitespace-nowrap">No. Pendaftaran</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Nama Calon Murid</th>
                {showSchoolColumn && <th className="py-2.5 px-4 whitespace-nowrap">Madrasah Tujuan</th>}
                <th className="py-2.5 px-4 whitespace-nowrap">Jalur</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Sekolah Asal</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Status Data</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {filtered.map((app) => {
                const stu = students[app.registration_number];
                const origin = schoolOrigins[app.registration_number];
                const statusKey = getApplicationDataStatusKey(app);
                const sMeta = DATA_STATUS_META[statusKey];
                return (
                  <tr
                    key={app.registration_number}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-4 font-mono text-slate-700 dark:text-white tabular-nums whitespace-nowrap">
                      {app.registration_number}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                      {stu?.name || 'Calon Murid'}
                    </td>
                    {showSchoolColumn && (
                      <td className="py-3 px-4 text-slate-600 dark:text-white max-w-[200px] truncate">
                        {schoolMap[app.school_id] || '-'}
                      </td>
                    )}
                    <td className="py-3 px-4 text-slate-600 dark:text-white capitalize whitespace-nowrap">
                      {app.pathway}
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-white max-w-[200px] truncate">
                      {origin?.school_name || '-'}
                    </td>
                    <td className={`py-3 px-4 text-right font-semibold whitespace-nowrap ${sMeta.className}`}>
                      {sMeta.label}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {applications.length > 0 && (
        <div className="px-4 sm:px-5 py-3 border-t border-slate-100 dark:border-slate-800/70 flex items-center justify-between text-xs text-slate-500 dark:text-white">
          <span className="tabular-nums">
            Menampilkan {filtered.length} dari {applications.length} pendaftar terbaru
          </span>
          <span className="text-[11px] text-slate-400 dark:text-white">
            Data tersinkronisasi otomatis
          </span>
        </div>
      )}
    </section>
  );
};
