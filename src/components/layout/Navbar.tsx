import React, { useState, useRef, useEffect } from 'react';
import {
  User,
  ChevronDown,
  LogOut,
  QrCode,
  Menu,
} from 'lucide-react';
import { User as UserType, School, SystemSettings } from '../../types/sipma';
import { normalizeImageUrl, handleImageError } from '../../utils/imageUrl';
import { NotificationBellDropdown } from '../common/NotificationBellDropdown';
import { NewApplicantItem } from '../common/NewApplicantNotificationBanner';

interface Props {
  currentUser: UserType | null;
  currentSchool?: School | null;
  settings?: SystemSettings | null;
  onNavigateHome: () => void;
  onOpenProfile?: () => void;
  onOpenQRScanner?: () => void;
  onToggleSidebar?: () => void;
  isSidebarOpen?: boolean;
  shiftForSidebar?: boolean;
  onLogout?: () => void;
  notifications?: NewApplicantItem[];
  unreadNotificationsCount?: number;
  onOpenApplicantFromNotification?: (regNumber: string) => void;
  onMarkAllNotificationsAsRead?: () => void;
}

export const Navbar: React.FC<Props> = ({
  currentUser,
  currentSchool,
  settings,
  onNavigateHome,
  onOpenProfile,
  onOpenQRScanner,
  onToggleSidebar,
  isSidebarOpen,
  shiftForSidebar = false,
  onLogout,
  notifications = [],
  unreadNotificationsCount = 0,
  onOpenApplicantFromNotification,
  onMarkAllNotificationsAsRead,
}) => {
  const [isUserMenuOpen, setIsUserMenuOpen] = useState<boolean>(false);
  const userMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setIsUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const appName = settings?.app_name || 'SIPMA';
  const appTagline = settings?.app_tagline || 'Sistem Penerimaan Murid Madrasah';
  const appLogo = settings?.app_logo;

  const userInitial = (currentUser?.name || 'U').trim().charAt(0).toUpperCase();
  const roleLabel =
    currentUser?.role === 'admin_pusat'
      ? 'Admin Pusat'
      : currentUser?.role === 'admin_sekolah'
      ? currentSchool?.school_name || 'Admin Madrasah'
      : currentUser?.role === 'operator_sekolah'
      ? currentSchool?.school_name || 'Operator Madrasah'
      : 'Calon Murid';

  return (
    <header
      className={`bg-white border-b border-slate-200 fixed top-0 right-0 z-30 transition-[left] duration-200 ease-out ${
        shiftForSidebar ? 'left-0 lg:left-[272px]' : 'left-0'
      }`}
    >
      <div className="h-[3px] bg-[#053b2e]" />
      <div className="w-full px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4">
        {/* Left: Navigation Toggle & Brand */}
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 overflow-hidden">
          {currentUser ? (
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
              {onToggleSidebar && !isSidebarOpen && (
                <button
                  type="button"
                  onClick={onToggleSidebar}
                  className="w-9 h-9 flex items-center justify-center rounded-md border transition-colors cursor-pointer shrink-0 bg-white text-slate-700 border-slate-200 hover:bg-slate-100 hover:text-slate-950"
                  title="Buka Menu Navigasi"
                  aria-label="Buka Menu Navigasi"
                  aria-expanded={false}
                >
                  <Menu className="w-[18px] h-[18px]" />
                </button>
              )}

              <button
                type="button"
                onClick={onNavigateHome}
                className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer group"
              >
                {appLogo ? (
                  <img
                    src={normalizeImageUrl(appLogo)}
                    alt={appName}
                    className="w-8 h-8 object-contain rounded shrink-0 bg-white"
                    referrerPolicy="no-referrer"
                    onError={(e) => handleImageError(e)}
                  />
                ) : (
                  <div className="w-8 h-8 rounded bg-[#053b2e] text-white flex items-center justify-center font-display font-bold text-sm shrink-0">
                    {appName.charAt(0) || 'S'}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="font-display font-semibold text-[13.5px] sm:text-sm text-slate-900 leading-tight truncate group-hover:text-[#053b2e] transition-colors">
                    {appTagline}
                  </div>
                  <div className="hidden sm:block text-[11.5px] text-slate-500 truncate">
                    {appName} &middot; {roleLabel}
                  </div>
                </div>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onNavigateHome}
              className="flex items-center gap-2.5 text-left group cursor-pointer min-w-0"
            >
              {appLogo ? (
                <img
                  src={normalizeImageUrl(appLogo)}
                  alt={appName}
                  className="w-8 h-8 object-contain rounded shrink-0 bg-white"
                  referrerPolicy="no-referrer"
                  onError={(e) => handleImageError(e)}
                />
              ) : (
                <div className="w-8 h-8 rounded bg-[#053b2e] text-white flex items-center justify-center font-display font-bold text-sm shrink-0">
                  {appName.charAt(0) || 'S'}
                </div>
              )}
              <div className="min-w-0">
                <div className="font-display font-semibold text-sm text-slate-900 leading-tight group-hover:text-[#053b2e] transition-colors truncate max-w-[160px] sm:max-w-none">
                  {appName}
                </div>
                <div className="text-[11.5px] text-slate-500 truncate max-w-[160px] sm:max-w-none">
                  {appTagline}
                </div>
              </div>
            </button>
          )}
        </div>

        {/* Right: Actions & Account */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {currentUser ? (
            <div className="flex items-center gap-1.5 sm:gap-2">
              {currentUser.role !== 'calon_murid' && onOpenQRScanner && (
                <button
                  type="button"
                  onClick={onOpenQRScanner}
                  className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 hover:text-slate-950 border border-slate-200 rounded-md text-xs font-medium transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                  title="Pindai QR Bukti Pendaftaran"
                >
                  <QrCode className="w-4 h-4 text-[#053b2e] shrink-0" />
                  <span className="hidden md:inline">Pindai QR</span>
                </button>
              )}

              {currentUser.role !== 'calon_murid' && onOpenApplicantFromNotification && onMarkAllNotificationsAsRead && (
                <NotificationBellDropdown
                  notifications={notifications}
                  unreadCount={unreadNotificationsCount}
                  onOpenApplicant={onOpenApplicantFromNotification}
                  onMarkAllAsRead={onMarkAllNotificationsAsRead}
                />
              )}

              <div className="relative" ref={userMenuRef}>
                <button
                  type="button"
                  onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
                  className={`min-h-[36px] flex items-center gap-2 rounded-md transition-colors cursor-pointer px-2 sm:px-2.5 py-1.5 border ${
                    isUserMenuOpen
                      ? 'bg-slate-100 border-slate-300 text-slate-950'
                      : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-700 hover:text-slate-950'
                  }`}
                  title="Menu Akun"
                  aria-label="Menu Akun"
                  aria-expanded={isUserMenuOpen}
                >
                  <span className="w-6 h-6 rounded bg-[#053b2e] text-white text-[11px] font-semibold flex items-center justify-center shrink-0">
                    {userInitial}
                  </span>
                  <span className="hidden md:block text-xs font-medium text-slate-800 max-w-[140px] truncate whitespace-nowrap">
                    {currentUser.name}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform duration-150 text-slate-400 ${
                      isUserMenuOpen ? 'rotate-180 text-slate-700' : ''
                    }`}
                  />
                </button>

                {isUserMenuOpen && (
                  <div className="absolute right-0 mt-1.5 w-56 bg-white rounded-lg border border-slate-200 shadow-lg py-1 z-50">
                    <div className="px-3.5 py-2.5 border-b border-slate-100">
                      <div className="text-[13px] font-semibold text-slate-900 truncate">
                        {currentUser.name}
                      </div>
                      <div className="text-[11.5px] text-slate-500 truncate mt-0.5 tabular-nums">
                        {currentUser.email || currentUser.phone || currentUser.registration_number || '-'}
                      </div>
                    </div>

                    <div className="p-1 space-y-0.5">
                      {onOpenProfile && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsUserMenuOpen(false);
                            onOpenProfile();
                          }}
                          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[13px] font-medium text-slate-700 hover:text-slate-950 hover:bg-slate-100 transition-colors cursor-pointer text-left"
                        >
                          <User className="w-4 h-4 text-slate-400 shrink-0" />
                          <span>Profil Akun</span>
                        </button>
                      )}

                      {onLogout && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsUserMenuOpen(false);
                            onLogout();
                          }}
                          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[13px] font-medium text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer text-left"
                        >
                          <LogOut className="w-4 h-4 text-rose-600 shrink-0" />
                          <span>Keluar</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={onNavigateHome}
              className="min-h-[36px] px-3.5 py-1.5 rounded-md border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-950 transition-colors cursor-pointer whitespace-nowrap"
            >
              Beranda
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
