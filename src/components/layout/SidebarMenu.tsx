import React, { useState, useEffect } from 'react';
import {
  LayoutDashboard,
  Users,
  Award,
  Archive,
  UserCheck,
  MapPin,
  Settings,
  Building2,
  ShieldCheck,
  History,
  Bell,
  FileEdit,
  Download,
  User,
  X,
  PanelLeftClose,
  ChevronDown,
  CheckSquare,
} from 'lucide-react';
import { User as UserType, School, SystemSettings } from '../../types/sipma';
import { normalizeImageUrl, handleImageError } from '../../utils/imageUrl';
import { storageService } from '../../services/storageService';

export interface SidebarStats {
  totalSchools?: number;
  totalApps?: number;
  totalAuditLogs?: number;
  schoolAppsCount?: number;
  schoolDocsCount?: number;
  operatorsCount?: number;
}

interface NavLeafItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
  subTab?: string;
  children?: Array<{
    id: string;
    subTab: string;
    label: string;
  }>;
}

interface NavSection {
  title: string;
  items: NavLeafItem[];
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onToggle: () => void;
  currentUser: UserType | null;
  currentSchool?: School | null;
  settings?: SystemSettings | null;
  activeTab: string;
  activeSubTab?: string;
  onSelectTab: (tabId: string, subTab?: string) => void;
  stats?: SidebarStats;
  onLogout: () => void;
  onOpenProfile?: () => void;
}

export const SidebarMenu: React.FC<Props> = ({
  isOpen,
  onClose,
  currentUser,
  currentSchool,
  settings,
  activeTab,
  activeSubTab,
  onSelectTab,
  stats = {},
}) => {
  const [openParentIds, setOpenParentIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (activeTab === 'config') {
      setOpenParentIds((prev) => ({ ...prev, config: true }));
    }
  }, [activeTab]);

  if (!currentUser) return null;

  const appName = settings?.app_name || 'SIPMA';
  const appLogo = settings?.app_logo;

  const isOperator = currentUser.role === 'operator_sekolah';
  const isSchoolAdmin = currentUser.role === 'admin_sekolah';
  const isCentralAdmin = currentUser.role === 'admin_pusat';
  const isSchoolStaff = isSchoolAdmin || isOperator;

  const targetSchool = isSchoolStaff
    ? currentSchool || (currentUser.school_id ? storageService.getSchoolById(currentUser.school_id) : null)
    : null;

  const displayLogo = isSchoolStaff && targetSchool?.logo_url ? targetSchool.logo_url : appLogo;
  const displayName = isSchoolStaff && targetSchool?.school_name ? String(targetSchool.school_name) : appName;

  const nsmStr = targetSchool?.nsm !== undefined && targetSchool?.nsm !== null ? String(targetSchool.nsm).trim() : '';
  const npsnStr = targetSchool?.npsn !== undefined && targetSchool?.npsn !== null ? String(targetSchool.npsn).trim() : '';

  const displaySubtitle = isSchoolStaff
    ? nsmStr
      ? nsmStr.toUpperCase().startsWith('NSM')
        ? nsmStr
        : `NSM ${nsmStr}`
      : npsnStr
      ? `NPSN ${npsnStr}`
      : 'Madrasah'
    : isCentralAdmin
    ? 'Panel Pusat'
    : 'Portal Pendaftar';

  const roleLabel =
    currentUser.role === 'admin_pusat'
      ? 'Administrator Pusat'
      : currentUser.role === 'admin_sekolah'
      ? 'Admin Madrasah'
      : currentUser.role === 'operator_sekolah'
      ? 'Operator Madrasah'
      : currentUser.registration_number
      ? `No. Reg ${currentUser.registration_number}`
      : 'Calon Murid';

  const sections: NavSection[] = isCentralAdmin
    ? [
        {
          title: 'Ringkasan',
          items: [
            { id: 'overview', label: 'Beranda Statistik', icon: LayoutDashboard },
            { id: 'map', label: 'Peta Sebaran', icon: MapPin },
          ],
        },
        {
          title: 'Kelembagaan',
          items: [
            { id: 'schools', label: 'Satuan Madrasah', icon: Building2, badge: stats.totalSchools },
            { id: 'applicants', label: 'Semua Pendaftar', icon: Users, badge: stats.totalApps },
            { id: 'admins', label: 'Akun Admin Madrasah', icon: ShieldCheck },
          ],
        },
        {
          title: 'Sistem',
          items: [
            { id: 'announcements', label: 'Pengumuman', icon: Bell },
            { id: 'logs', label: 'Catatan Aktivitas', icon: History, badge: stats.totalAuditLogs },
            {
              id: 'config',
              label: 'Pengaturan Database',
              icon: Settings,
              children: [
                { id: 'config', subTab: 'config', label: 'Koneksi Database' },
                { id: 'config', subTab: 'realtime', label: 'Sinkronisasi Realtime' },
                { id: 'config', subTab: 'backup', label: 'Backup & Restore' },
                { id: 'config', subTab: 'guide', label: 'Panduan Pemasangan' },
                { id: 'config', subTab: 'code', label: 'Kode Backend (Code.gs)' },
              ],
            },
          ],
        },
      ]
    : isSchoolStaff
    ? [
        {
          title: 'Ringkasan',
          items: [
            { id: 'overview', label: 'Beranda Statistik', icon: LayoutDashboard },
            { id: 'map', label: 'Peta Sebaran Murid', icon: MapPin },
          ],
        },
        {
          title: 'Penerimaan',
          items: [
            { id: 'applicants', label: 'Data Pendaftar', icon: Users, badge: stats.schoolAppsCount },
            { id: 'selection', label: 'Seleksi & Kelulusan', icon: Award },
          ],
        },
        {
          title: 'Arsip Berkas',
          items: [
            { id: 'archives', subTab: 'detection', label: 'Cek Kelengkapan', icon: CheckSquare },
            { id: 'archives', subTab: 'files_gallery', label: 'Berkas Terarsip', icon: Archive, badge: stats.schoolDocsCount },
          ],
        },
        ...(!isOperator
          ? [
              {
                title: 'Madrasah',
                items: [
                  { id: 'settings', label: 'Pengaturan & Zonasi', icon: Settings },
                  { id: 'operators', label: 'Tim Operator', icon: UserCheck, badge: stats.operatorsCount },
                ],
              },
            ]
          : []),
      ]
    : [
        {
          title: 'Pendaftaran',
          items: [
            { id: 'overview', label: 'Status Seleksi', icon: LayoutDashboard },
            { id: 'form', label: 'Formulir Pendaftaran', icon: FileEdit },
            { id: 'download_bukti', label: 'Bukti Pendaftaran', icon: Download },
          ],
        },
        {
          title: 'Akun & Informasi',
          items: [
            { id: 'profile', label: 'Profil Calon Murid', icon: User },
            { id: 'announcements', label: 'Pengumuman', icon: Bell },
          ],
        },
      ];

  // Keep sidebar strictly open until user explicitly clicks the close/toggle button.
  const handleNavigate = (tabId: string, subTab?: string) => {
    onSelectTab(tabId, subTab);
  };

  // Menu items with sub-menus only reveal/collapse their options — never auto-open a child tab.
  const toggleParentMenu = (id: string) => {
    setOpenParentIds((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const isItemActive = (item: NavLeafItem) => {
    if (item.id !== activeTab) return false;
    if (item.children && item.children.length > 0) return false;
    if (item.subTab) {
      return item.subTab === (activeSubTab || '');
    }
    return true;
  };

  const isChildActive = (id: string, subTab: string) => {
    if (id !== activeTab) return false;
    const currentSub = activeSubTab || (activeTab === 'config' ? 'config' : '');
    return subTab === currentSub;
  };

  return (
    <>
      {/* Mobile-only backdrop without click-to-close so sidebar stays open until close button is clicked */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-slate-950/45 z-40 lg:hidden transition-opacity duration-200"
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 lg:z-40 w-[272px] max-w-[84vw] bg-white dark:bg-[#0e1726] text-slate-800 dark:text-white border-r border-slate-200 dark:border-slate-800/80 flex flex-col transition-transform duration-200 ease-out overflow-hidden ${
          isOpen ? 'translate-x-0 shadow-xl lg:shadow-none' : '-translate-x-full pointer-events-none'
        }`}
        aria-label="Navigasi Utama"
      >
        {/* Top brand bar matching reference header height */}
        <div className="relative h-16 px-4 bg-white dark:bg-[#0e1726] border-b border-slate-200 dark:border-slate-800/80 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {displayLogo ? (
              <img
                src={normalizeImageUrl(displayLogo)}
                alt={displayName}
                className="w-8 h-8 object-contain rounded-lg bg-white p-0.5 ring-1 ring-slate-200 dark:ring-white/10 shrink-0"
                referrerPolicy="no-referrer"
                onError={(e) => handleImageError(e)}
              />
            ) : (
              <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-display font-bold text-sm shrink-0">
                {displayName.charAt(0) || 'S'}
              </div>
            )}
            <div className="min-w-0">
              <div
                className="font-display font-bold text-[13.5px] text-slate-900 dark:text-white leading-tight truncate"
                title={displayName}
              >
                {displayName}
              </div>
              <div className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 leading-tight truncate mt-0.5 tabular-nums">
                {displaySubtitle}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center text-slate-500 dark:text-white hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80 rounded-lg transition-colors cursor-pointer shrink-0"
            title="Tutup Menu"
            aria-label="Tutup Menu"
          >
            <PanelLeftClose className="w-[17px] h-[17px] hidden lg:block" />
            <X className="w-[17px] h-[17px] lg:hidden" />
          </button>
        </div>

        {/* Navigation list */}
        <nav className="relative flex-1 overflow-y-auto px-3 py-4 space-y-5 min-h-0">
          {sections.map((section) => (
            <div key={section.title}>
              <div className="px-2.5 mb-2 text-[11px] font-semibold tracking-wider text-slate-400 dark:text-white">
                {section.title}
              </div>

              <ul className="space-y-1">
                {section.items.map((item) => {
                  const Icon = item.icon;
                  const hasChildren = Boolean(item.children && item.children.length > 0);
                  const active = isItemActive(item);
                  const isParentOfActive = hasChildren && activeTab === item.id;
                  const isExpanded = Boolean(openParentIds[item.id]);

                  if (hasChildren && item.children) {
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => toggleParentMenu(item.id)}
                          className={`w-full min-h-[40px] flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13px] transition-colors text-left cursor-pointer ${
                            isParentOfActive
                              ? 'text-emerald-700 dark:text-white font-semibold bg-emerald-50 dark:bg-slate-800/70'
                              : 'text-slate-600 dark:text-white hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60 font-medium'
                          }`}
                          aria-expanded={isExpanded}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <Icon
                              className={`w-[17px] h-[17px] shrink-0 ${
                                isParentOfActive
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-slate-400 dark:text-white'
                              }`}
                            />
                            <span className="truncate whitespace-nowrap">{item.label}</span>
                          </span>
                          <ChevronDown
                            className={`w-4 h-4 shrink-0 transition-transform duration-150 ${
                              isParentOfActive
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-slate-400 dark:text-white'
                            } ${isExpanded ? 'rotate-0' : '-rotate-90'}`}
                          />
                        </button>

                        {isExpanded && (
                          <ul className="mt-1 space-y-0.5 pl-[34px] pr-1">
                            {item.children.map((child) => {
                              const childActive = isChildActive(child.id, child.subTab);
                              return (
                                <li key={`${child.id}-${child.subTab}`}>
                                  <button
                                    type="button"
                                    onClick={() => handleNavigate(child.id, child.subTab)}
                                    className={`w-full min-h-[36px] flex items-center px-2.5 py-1.5 rounded-lg text-[12.5px] transition-colors text-left cursor-pointer ${
                                      childActive
                                        ? 'bg-emerald-500 text-white font-semibold'
                                        : 'text-slate-600 dark:text-white hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60 font-normal'
                                    }`}
                                  >
                                    <span className="truncate whitespace-nowrap">{child.label}</span>
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </li>
                    );
                  }

                  return (
                    <li key={`${item.id}-${item.subTab || 'root'}`}>
                      <button
                        type="button"
                        onClick={() => handleNavigate(item.id, item.subTab)}
                        aria-current={active ? 'page' : undefined}
                        className={`w-full min-h-[40px] flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13px] transition-colors text-left cursor-pointer ${
                          active
                            ? 'bg-emerald-500 text-white font-semibold'
                            : 'text-slate-600 dark:text-white hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60 font-medium'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon
                            className={`w-[17px] h-[17px] shrink-0 ${
                              active ? 'text-white' : 'text-slate-400 dark:text-white'
                            }`}
                          />
                          <span className="truncate whitespace-nowrap">{item.label}</span>
                        </span>

                        {item.badge !== undefined && item.badge > 0 && (
                          <span
                            className={`text-[11.5px] font-mono tabular-nums shrink-0 ${
                              active ? 'text-emerald-50 font-semibold' : 'text-slate-400 dark:text-white'
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        {/* Bottom account footer */}
        <div className="relative px-4 py-3.5 border-t border-slate-200 dark:border-slate-800/80 bg-slate-50/70 dark:bg-[#0b1220]/70 shrink-0">
          <div className="min-w-0">
            <div className="text-[13px] font-semibold text-slate-900 dark:text-white truncate">
              {currentUser.name}
            </div>
            <div className="text-[11.5px] text-slate-500 dark:text-white truncate mt-0.5 tabular-nums">
              {roleLabel}
            </div>
          </div>
        </div>
      </aside>
    </>
  );
};
