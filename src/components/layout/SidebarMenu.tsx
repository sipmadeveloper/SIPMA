import React, { useState, useEffect } from 'react';
import {
  TrendingUp,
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
  GraduationCap,
  Calendar,
  ChevronDown,
  ChevronRight,
  CheckSquare,
  Database,
  Cloud,
  HardDrive,
  FileText,
  Code,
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

export interface NavSubItem {
  id: string;
  label: string;
  icon?: any;
  badge?: number;
  subTab?: string;
  subItems?: NavSubItem[];
}

export interface NavParentMenu {
  id: string;
  label: string;
  icon: any;
  badge?: number;
  subItems: NavSubItem[];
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
  const [openMenuIds, setOpenMenuIds] = useState<Record<string, boolean>>({});
  const [openSubMenuIds, setOpenSubMenuIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!currentUser) return;
    const isCentral = currentUser.role === 'admin_pusat';
    const isStaff = currentUser.role === 'admin_sekolah' || currentUser.role === 'operator_sekolah';

    let targetMenuId: string | null = null;
    if (isCentral) {
      if (activeTab === 'overview' || activeTab === 'map') targetMenuId = 'menu_central_dashboard';
      else if (activeTab === 'schools' || activeTab === 'admins' || activeTab === 'applicants') targetMenuId = 'menu_central_institutions';
      else if (activeTab === 'config' || activeTab === 'announcements' || activeTab === 'logs') targetMenuId = 'menu_central_system';
    } else if (isStaff) {
      if (activeTab === 'overview' || activeTab === 'map') targetMenuId = 'menu_school_dashboard';
      else if (activeTab === 'applicants' || activeTab === 'selection') targetMenuId = 'menu_school_applicants';
      else if (activeTab === 'archives') targetMenuId = 'menu_school_archives';
      else if (activeTab === 'settings' || activeTab === 'operators') targetMenuId = 'menu_school_settings';
    } else {
      if (activeTab === 'overview' || activeTab === 'form' || activeTab === 'download_bukti') targetMenuId = 'menu_student_registration';
      else if (activeTab === 'profile' || activeTab === 'announcements') targetMenuId = 'menu_student_info';
    }

    if (targetMenuId) {
      setOpenMenuIds((prev) => ({
        ...prev,
        [targetMenuId as string]: true,
      }));
    }
    if (activeTab === 'config') {
      setOpenSubMenuIds((prev) => ({
        ...prev,
        config: true,
      }));
    }
  }, [activeTab, currentUser]);

  if (!currentUser) return null;

  const appName = settings?.app_name || 'SIPMA';
  const appLogo = settings?.app_logo;
  const academicYear =
    settings?.academic_year_label ||
    `${settings?.application_year || '2027'}/${(parseInt(String(settings?.application_year || '2027'), 10) || 2027) + 1}`;

  const isOperator = currentUser.role === 'operator_sekolah';
  const isSchoolAdmin = currentUser.role === 'admin_sekolah';
  const isCentralAdmin = currentUser.role === 'admin_pusat';

  const isSchoolStaff = isSchoolAdmin || isOperator;
  const targetSchool = isSchoolStaff
    ? currentSchool || (currentUser?.school_id ? storageService.getSchoolById(currentUser.school_id) : null)
    : null;

  const displayLogo = isSchoolStaff && targetSchool?.logo_url ? targetSchool.logo_url : appLogo;
  const displayName = isSchoolStaff && targetSchool?.school_name ? String(targetSchool.school_name) : appName;

  const nsmStr = targetSchool?.nsm !== undefined && targetSchool?.nsm !== null ? String(targetSchool.nsm).trim() : '';
  const npsnStr = targetSchool?.npsn !== undefined && targetSchool?.npsn !== null ? String(targetSchool.npsn).trim() : '';

  const displaySubtitle = isSchoolStaff
    ? nsmStr
      ? (nsmStr.toUpperCase().startsWith('NSM') ? nsmStr : `NSM: ${nsmStr}`)
      : (npsnStr ? `NPSN: ${npsnStr}` : 'Madrasah')
    : 'Portal Navigasi';

  const getNavMenus = (): NavParentMenu[] => {
    if (isCentralAdmin) {
      return [
        {
          id: 'menu_central_dashboard',
          label: 'Dashboard & Analitik',
          icon: TrendingUp,
          subItems: [
            { id: 'overview', label: 'Ringkasan & Analitik', icon: TrendingUp },
            { id: 'map', label: 'Peta Sebaran Wilayah', icon: MapPin },
          ],
        },
        {
          id: 'menu_central_institutions',
          label: 'Lembaga & Pendaftar',
          icon: Building2,
          badge: (stats.totalSchools || 0) + (stats.totalApps || 0),
          subItems: [
            { id: 'schools', label: 'Satuan Madrasah', icon: Building2, badge: stats.totalSchools },
            { id: 'admins', label: 'Akun Admin Madrasah', icon: ShieldCheck },
            { id: 'applicants', label: 'Semua Pendaftar', icon: Users, badge: stats.totalApps },
          ],
        },
        {
          id: 'menu_central_system',
          label: 'Sistem & Informasi',
          icon: Settings,
          badge: stats.totalAuditLogs,
          subItems: [
            {
              id: 'config',
              label: 'Sinkronisasi & Pengaturan',
              icon: Settings,
              subItems: [
                { id: 'config', subTab: 'config', label: 'Konfigurasi & Koneksi Database', icon: Database },
                { id: 'config', subTab: 'realtime', label: 'Sinkronisasi Realtime', icon: Cloud },
                { id: 'config', subTab: 'backup', label: 'Backup & Restore Database', icon: HardDrive },
                { id: 'config', subTab: 'guide', label: 'Panduan Setup (GAS & Vercel)', icon: FileText },
                { id: 'config', subTab: 'code', label: 'Kode Backend (Code.gs)', icon: Code },
              ],
            },
            { id: 'announcements', label: 'Pengumuman Resmi', icon: Bell },
            { id: 'logs', label: 'Audit Log Sistem', icon: History, badge: stats.totalAuditLogs },
          ],
        },
      ];
    }

    if (isSchoolAdmin || isOperator) {
      return [
        {
          id: 'menu_school_dashboard',
          label: 'Dashboard & Wilayah',
          icon: TrendingUp,
          subItems: [
            { id: 'overview', label: 'Ringkasan & Statistik', icon: TrendingUp },
            { id: 'map', label: 'Peta Sebaran Murid', icon: MapPin },
          ],
        },
        {
          id: 'menu_school_applicants',
          label: 'Manajemen Pendaftar',
          icon: Users,
          badge: stats.schoolAppsCount,
          subItems: [
            { id: 'applicants', label: 'Data Pendaftar', icon: Users, badge: stats.schoolAppsCount },
            { id: 'selection', label: 'Proses Seleksi & Kelulusan', icon: Award },
          ],
        },
        {
          id: 'menu_school_archives',
          label: 'Arsip Digital Dokumen',
          icon: Archive,
          badge: stats.schoolDocsCount,
          subItems: [
            { id: 'archives', subTab: 'detection', label: 'Deteksi Kelengkapan Berkas', icon: CheckSquare },
            { id: 'archives', subTab: 'files_gallery', label: 'Daftar Berkas Terarsip', icon: Archive, badge: stats.schoolDocsCount },
          ],
        },
        ...(!isOperator
          ? [
              {
                id: 'menu_school_settings',
                label: 'Pengaturan Madrasah',
                icon: Settings,
                subItems: [
                  { id: 'settings', label: 'Pengaturan & Zonasi', icon: Settings },
                  { id: 'operators', label: 'Tim Operator Madrasah', icon: UserCheck, badge: stats.operatorsCount },
                ],
              },
            ]
          : []),
      ];
    }

    return [
      {
        id: 'menu_student_registration',
        label: 'Pendaftaran PPDB',
        icon: GraduationCap,
        subItems: [
          { id: 'overview', label: 'Beranda & Status Seleksi', icon: TrendingUp },
          { id: 'form', label: 'Formulir Pendaftaran', icon: FileEdit },
          { id: 'download_bukti', label: 'Unduh Bukti Pendaftaran', icon: Download },
        ],
      },
      {
        id: 'menu_student_info',
        label: 'Informasi & Akun',
        icon: User,
        subItems: [
          { id: 'profile', label: 'Profil Calon Murid', icon: User },
          { id: 'announcements', label: 'Pengumuman Resmi', icon: Bell },
        ],
      },
    ];
  };

  const navMenus = getNavMenus();

  const toggleMenu = (menuId: string) => {
    setOpenMenuIds((prev) => ({
      ...prev,
      [menuId]: !prev[menuId],
    }));
  };

  const toggleSubMenu = (subItemId: string, defaultSubTab?: string) => {
    const willOpen = !openSubMenuIds[subItemId];
    setOpenSubMenuIds((prev) => ({
      ...prev,
      [subItemId]: willOpen,
    }));
    if (willOpen) {
      onSelectTab(subItemId, activeSubTab || defaultSubTab || 'config');
    }
  };

  const handleSubItemClick = (subItem: NavSubItem) => {
    if (subItem.subItems && subItem.subItems.length > 0) {
      toggleSubMenu(subItem.id, subItem.subItems[0]?.subTab);
      return;
    }
    onSelectTab(subItem.id, subItem.subTab);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      onClose();
    }
  };

  const isSubItemActive = (subItem: NavSubItem) => {
    if (subItem.id !== activeTab) return false;
    if (subItem.subTab) {
      const currentSub = activeSubTab || (activeTab === 'config' ? 'config' : '');
      return subItem.subTab === currentSub;
    }
    return !subItem.subItems || subItem.subItems.length === 0;
  };

  const hasActiveSubChild = (subItem: NavSubItem) => {
    if (subItem.id !== activeTab) return false;
    if (!subItem.subItems || subItem.subItems.length === 0) return true;
    return subItem.subItems.some((child) => isSubItemActive(child));
  };

  const sidebarContent = (
    <div className="h-full flex flex-col justify-between bg-white text-slate-800 border-r border-slate-200">
      <div className="flex-1 flex flex-col min-h-0">
        {/* Top Crest Header of Sidebar */}
        <div className="px-4 py-3.5 bg-[#053b2e] text-white border-b border-emerald-950 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {displayLogo ? (
              <img
                src={normalizeImageUrl(displayLogo)}
                alt={displayName}
                className="w-9 h-9 object-contain rounded-lg border border-white/15 bg-white p-0.5 shrink-0"
                referrerPolicy="no-referrer"
                onError={(e) => handleImageError(e)}
              />
            ) : (
              <div className="w-9 h-9 rounded-lg bg-[#065f46] border border-emerald-400/25 text-amber-300 flex items-center justify-center font-bold text-sm shrink-0">
                {displayName.charAt(0) || 'M'}
              </div>
            )}
            <div className="min-w-0">
              <div className="font-display font-bold text-sm text-white leading-tight truncate" title={displayName}>
                {displayName}
              </div>
              <div className="text-[11px] font-medium text-amber-300 tracking-wide truncate font-mono tabular-nums">
                {displaySubtitle}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-emerald-200 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
            title="Tutup Menu Navigasi"
          >
            <PanelLeftClose className="w-4 h-4 hidden lg:block" />
            <X className="w-5 h-5 lg:hidden" />
          </button>
        </div>

        {/* User Identity Row */}
        <div className="px-4 py-3 bg-[#FAFBF9] border-b border-slate-200 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#065f46] text-amber-200 flex items-center justify-center font-bold text-xs shrink-0">
              {currentUser.role === 'admin_pusat' && <ShieldCheck className="w-4 h-4 text-amber-200" />}
              {(currentUser.role === 'admin_sekolah' || currentUser.role === 'operator_sekolah') && (
                <Building2 className="w-4 h-4 text-amber-200" />
              )}
              {currentUser.role === 'calon_murid' && <GraduationCap className="w-4 h-4 text-amber-200" />}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 truncate">
                {currentUser.name}
              </div>
              <div className="text-[11px] text-slate-600 truncate font-medium tabular-nums">
                {currentUser.role === 'admin_pusat' && 'Administrator Pusat'}
                {currentUser.role === 'admin_sekolah' && (currentSchool?.school_name || 'Admin Madrasah')}
                {currentUser.role === 'operator_sekolah' && (currentSchool?.school_name || 'Operator Madrasah')}
                {currentUser.role === 'calon_murid' && `No. Reg ${currentUser.registration_number || '-'}`}
              </div>
            </div>
          </div>
        </div>

        {/* Navigation Links */}
        <div className="p-3 space-y-2 overflow-y-auto flex-1 min-h-0">
          <div className="px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Navigasi Utama
          </div>

          <div className="space-y-1">
            {navMenus.map((menu) => {
              const MenuIcon = menu.icon;
              const isMenuOpen = Boolean(openMenuIds[menu.id]);
              const hasActiveChild = menu.subItems.some((sub) => isSubItemActive(sub));

              return (
                <div key={menu.id} className="space-y-1">
                  <button
                    type="button"
                    onClick={() => toggleMenu(menu.id)}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition-all text-left cursor-pointer group ${
                      hasActiveChild
                        ? 'bg-emerald-50/90 text-emerald-950 border border-emerald-200/70'
                        : isMenuOpen
                        ? 'text-slate-900 hover:bg-emerald-50/50'
                        : 'text-slate-600 hover:text-emerald-950 hover:bg-emerald-50/40'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <MenuIcon
                        className={`w-4 h-4 shrink-0 transition-colors ${
                          hasActiveChild || isMenuOpen
                            ? 'text-emerald-800'
                            : 'text-slate-500 group-hover:text-emerald-800'
                        }`}
                      />
                      <span className="truncate">{menu.label}</span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {menu.badge !== undefined && menu.badge > 0 && (
                        <span className="text-[11px] font-semibold text-emerald-800 tabular-nums">
                          {menu.badge}
                        </span>
                      )}
                      <ChevronDown
                        className={`w-3.5 h-3.5 text-slate-500 transition-transform duration-200 ${
                          isMenuOpen ? 'rotate-0 text-emerald-800' : '-rotate-90'
                        }`}
                      />
                    </div>
                  </button>

                  {isMenuOpen && (
                    <div className="ml-3 pl-2.5 border-l border-emerald-200/80 my-1 space-y-0.5 py-0.5 animate-in fade-in duration-200">
                      {menu.subItems.map((subItem, sIdx) => {
                        const SubIcon = subItem.icon || ChevronRight;
                        const hasSubSubItems = Boolean(subItem.subItems && subItem.subItems.length > 0);
                        const isSubMenuOpen = Boolean(openSubMenuIds[subItem.id]);
                        const isParentActive = hasActiveSubChild(subItem);
                        const isActive = isSubItemActive(subItem);

                        if (hasSubSubItems) {
                          return (
                            <div key={`${subItem.id}-${sIdx}`} className="space-y-0.5">
                              <button
                                type="button"
                                onClick={() => toggleSubMenu(subItem.id, subItem.subItems?.[0]?.subTab)}
                                className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs transition-all text-left cursor-pointer group ${
                                  isParentActive
                                    ? 'bg-emerald-50 text-emerald-900 font-semibold border border-emerald-200/70'
                                    : 'text-slate-600 hover:text-emerald-950 hover:bg-emerald-50/50 font-medium'
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <SubIcon
                                    className={`w-3.5 h-3.5 shrink-0 ${
                                      isParentActive
                                        ? 'text-emerald-800'
                                        : 'text-slate-500 group-hover:text-emerald-800'
                                    }`}
                                  />
                                  <span className="truncate">{subItem.label}</span>
                                </div>

                                <ChevronDown
                                  className={`w-3.5 h-3.5 transition-transform duration-200 ${
                                    isParentActive ? 'text-emerald-800' : 'text-slate-500'
                                  } ${isSubMenuOpen ? 'rotate-0' : '-rotate-90'}`}
                                />
                              </button>

                              {isSubMenuOpen && subItem.subItems && (
                                <div className="ml-2.5 pl-2 border-l border-emerald-200/80 my-1 space-y-0.5 py-0.5 animate-in fade-in duration-150">
                                  {subItem.subItems.map((child, cIdx) => {
                                    const ChildIcon = child.icon || ChevronRight;
                                    const isChildActive = isSubItemActive(child);

                                    return (
                                      <button
                                        key={`${child.id}-${child.subTab || cIdx}`}
                                        type="button"
                                        onClick={() => handleSubItemClick(child)}
                                          className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[11px] transition-colors text-left cursor-pointer group ${
                                            isChildActive
                                              ? 'bg-[#065f46] text-white font-semibold'
                                              : 'text-slate-700 hover:text-emerald-950 hover:bg-slate-100 font-medium'
                                          }`}
                                        >
                                          <div className="flex items-center gap-2 min-w-0">
                                            <ChildIcon
                                              className={`w-3 h-3 shrink-0 ${
                                                isChildActive
                                                  ? 'text-amber-300'
                                                  : 'text-slate-500 group-hover:text-emerald-800'
                                              }`}
                                            />
                                            <span className="truncate">{child.label}</span>
                                          </div>
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            );
                          }

                          return (
                            <button
                              key={`${subItem.id}-${subItem.subTab || sIdx}`}
                              type="button"
                              onClick={() => handleSubItemClick(subItem)}
                              className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs transition-colors text-left cursor-pointer group ${
                                isActive
                                  ? 'bg-[#065f46] text-white font-semibold'
                                  : 'text-slate-700 hover:text-emerald-950 hover:bg-slate-100 font-medium'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <SubIcon
                                  className={`w-3.5 h-3.5 shrink-0 ${
                                    isActive
                                      ? 'text-amber-300'
                                      : 'text-slate-500 group-hover:text-emerald-800'
                                  }`}
                                />
                                <span className="truncate">{subItem.label}</span>
                              </div>

                              {subItem.badge !== undefined && subItem.badge > 0 && (
                                <span
                                  className={`text-[11px] font-semibold tabular-nums shrink-0 ${
                                    isActive ? 'text-amber-200' : 'text-slate-600 group-hover:text-emerald-800'
                                  }`}
                                >
                                  {subItem.badge}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Bottom Footer Area */}
        <div className="p-3 border-t border-slate-200 bg-[#FAFBF9]">
          <div className="px-3 py-2 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 text-slate-700 font-semibold">
              <Calendar className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span className="truncate">Tahun Pelajaran</span>
            </div>
            <span className="font-bold text-emerald-800 font-mono text-[11px] tabular-nums">
              {academicYear}
            </span>
          </div>
        </div>
      </div>
  );

  return (
    <>
      {isOpen && (
        <div
          onClick={onClose}
          className="fixed inset-0 bg-slate-950/45 backdrop-blur-xs z-40 animate-in fade-in duration-200"
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 w-72 sm:w-80 max-w-[85vw] bg-white shadow-2xl flex flex-col transition-transform duration-300 ease-in-out ${
          isOpen ? 'translate-x-0' : '-translate-x-full pointer-events-none'
        }`}
      >
        <div className="w-full h-full flex flex-col">
          {sidebarContent}
        </div>
      </aside>
    </>
  );
};
