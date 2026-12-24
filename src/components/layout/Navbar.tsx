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
    <header className="bg-white/98 backdrop-blur-xs border-b border-slate-200 fixed top-0 inset-x-0 z-30 w-full shadow-xs">
      <div className="h-1 bg-gradient-to-r from-[#053b2e] via-[#065f46] to-amber-500" />
      <div className="w-full px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4">
        {/* Left Side: Sidebar Toggle & Brand Identity */}
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 overflow-hidden">
          {currentUser ? (
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
              {onToggleSidebar && (
                <button
                  type="button"
                  onClick={onToggleSidebar}
                  className={`w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center rounded-xl transition-all border cursor-pointer shrink-0 active:scale-95 ${
                    isSidebarOpen
                      ? 'bg-emerald-800 text-amber-200 border-emerald-900 ring-2 ring-amber-400/25 shadow-xs'
                      : 'bg-emerald-50/60 hover:bg-emerald-100/70 text-emerald-900 border-emerald-200/80 hover:border-emerald-300'
                  }`}
                  title={isSidebarOpen ? 'Tutup Menu Navigasi' : 'Buka Menu Navigasi'}
                  aria-label={isSidebarOpen ? 'Tutup Menu Navigasi' : 'Buka Menu Navigasi'}
                >
                  <Menu className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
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
                    className="w-8 h-8 object-contain rounded-xl border border-emerald-200/90 ring-1 ring-amber-400/25 bg-white p-0.5 shrink-0"
                    referrerPolicy="no-referrer"
                    onError={(e) => handleImageError(e)}
                  />
                ) : (
                  <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-800 to-emerald-700 text-amber-300 ring-1 ring-amber-400/40 flex items-center justify-center font-bold text-sm shrink-0">
                    {appName.charAt(0) || 'S'}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="font-display font-bold text-sm text-slate-900 leading-tight truncate group-hover:text-emerald-800 transition-colors">
                    {appTagline}
                  </div>
                  <div className="hidden sm:block text-[11px] font-semibold text-emerald-800 truncate">
                    {appName} · {roleLabel}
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
                  className="w-9 h-9 object-contain rounded-xl border border-emerald-200/90 ring-1 ring-amber-400/25 bg-white p-0.5 shrink-0"
                  referrerPolicy="no-referrer"
                  onError={(e) => handleImageError(e)}
                />
              ) : (
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-800 to-emerald-700 text-amber-300 ring-1 ring-amber-400/40 flex items-center justify-center font-bold text-base shrink-0">
                  {appName.charAt(0) || 'S'}
                </div>
              )}
              <div className="min-w-0">
                <div className="font-display font-bold text-sm sm:text-base tracking-tight text-slate-900 leading-none group-hover:text-emerald-800 transition-colors truncate max-w-[160px] sm:max-w-none">
                  {appName}
                </div>
                <div className="text-[11px] font-semibold text-emerald-800 truncate max-w-[160px] sm:max-w-none mt-0.5">
                  {appTagline}
                </div>
              </div>
            </button>
          )}
        </div>

        {/* Right Side Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {currentUser ? (
            <div className="flex items-center gap-1.5 sm:gap-2">
              {currentUser.role !== 'calon_murid' && onOpenQRScanner && (
                <button
                  type="button"
                  onClick={onOpenQRScanner}
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 bg-emerald-50/90 hover:bg-emerald-100 text-emerald-900 border border-emerald-200/90 rounded-xl text-xs font-semibold transition-all cursor-pointer shrink-0 shadow-2xs"
                  title="Pindai QR Bukti Pendaftaran untuk verifikasi berkas otomatis"
                >
                  <QrCode className="w-3.5 h-3.5 text-amber-600 shrink-0" />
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

              {/* User Account Dropdown Trigger */}
              <div className="relative" ref={userMenuRef}>
                <button
                  type="button"
                  onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
                  className={`flex items-center gap-2 rounded-xl transition-all cursor-pointer active:scale-95 px-2 sm:px-2.5 py-1.5 border ${
                    isUserMenuOpen
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                      : 'bg-white hover:bg-emerald-50/60 border-emerald-200/70 text-slate-700 hover:text-emerald-950'
                  }`}
                  title="Klik untuk membuka pilihan profil akun & keluar"
                  aria-label="Menu Akun"
                  aria-expanded={isUserMenuOpen}
                >
                  <span className="w-6 h-6 rounded-lg bg-gradient-to-br from-emerald-800 to-emerald-700 text-amber-200 ring-1 ring-amber-400/35 text-[11px] font-bold flex items-center justify-center shrink-0">
                    {userInitial}
                  </span>
                  <span className="hidden md:block text-xs font-semibold text-slate-800 max-w-[140px] truncate">
                    {currentUser.name}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform duration-200 text-slate-500 ${
                      isUserMenuOpen ? 'rotate-180 text-emerald-700' : ''
                    }`}
                  />
                </button>

                {isUserMenuOpen && (
                  <div className="absolute right-0 mt-2 w-56 bg-white rounded-2xl border border-slate-200 shadow-lg p-1.5 z-50 animate-in fade-in zoom-in-95 duration-150">
                    <div className="px-3 py-2.5 border-b border-emerald-900/10 mb-1">
                      <div className="text-xs font-bold text-slate-900 truncate">
                        {currentUser.name}
                      </div>
                      <div className="text-[11px] font-medium text-slate-600 truncate mt-0.5">
                        {currentUser.email || currentUser.phone || currentUser.registration_number || '-'}
                      </div>
                    </div>

                    {onOpenProfile && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsUserMenuOpen(false);
                          onOpenProfile();
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 hover:text-emerald-900 hover:bg-emerald-50 transition-all cursor-pointer text-left"
                      >
                        <User className="w-4 h-4 text-emerald-700 shrink-0" />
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
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-rose-700 hover:bg-rose-50 transition-all cursor-pointer text-left border-t border-slate-100 mt-1"
                      >
                        <LogOut className="w-4 h-4 text-rose-600 shrink-0" />
                        <span>Keluar</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={onNavigateHome}
              className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Beranda
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
