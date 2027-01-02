import React, { useState, useRef, useEffect } from 'react';
import {
  Bell,
  CheckCheck,
  Inbox,
  Volume2,
  VolumeX,
  ExternalLink,
  X,
} from 'lucide-react';
import {
  NewApplicantItem,
  isNotificationSoundEnabled,
  setNotificationSoundEnabled,
  playApplicantArrivalChime,
} from './NewApplicantNotificationBanner';
import { normalizeImageUrl, handleImageError } from '../../utils/imageUrl';

interface Props {
  notifications: NewApplicantItem[];
  unreadCount: number;
  onOpenApplicant: (regNumber: string) => void;
  onMarkAllAsRead: () => void;
}

export const NotificationBellDropdown: React.FC<Props> = ({
  notifications,
  unreadCount,
  onOpenApplicant,
  onMarkAllAsRead,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [soundOn, setSoundOn] = useState(() => isNotificationSoundEnabled());
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const toggleSound = (e: React.MouseEvent) => {
    e.stopPropagation();
    const next = !soundOn;
    setSoundOn(next);
    setNotificationSoundEnabled(next);
    if (next) {
      playApplicantArrivalChime();
    }
  };

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`relative w-9 h-9 flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
          isOpen
            ? 'bg-slate-100 dark:bg-slate-800 text-slate-950 dark:text-white border-slate-300 dark:border-slate-600'
            : 'bg-white dark:bg-[#162235] text-slate-600 dark:text-white hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 border-slate-200 dark:border-slate-700/70'
        }`}
        title="Notifikasi Pendaftar Baru"
        aria-label="Buka Notifikasi Pendaftar Baru"
        aria-expanded={isOpen}
      >
        <Bell className="w-4 h-4" />

        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] px-1 items-center justify-center rounded-full bg-rose-600 text-[10px] font-semibold text-white tabular-nums">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-1.5 w-80 sm:w-96 max-w-[calc(100vw-1.25rem)] bg-white dark:bg-[#111c2d] rounded-xl shadow-xl border border-slate-200 dark:border-slate-700/80 overflow-hidden z-50">
          {/* Header */}
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-white dark:bg-[#111c2d]">
            <div className="min-w-0">
              <h4 className="text-[13.5px] font-semibold text-slate-900 dark:text-white leading-tight">
                Notifikasi Pendaftar
              </h4>
              <p className="text-[11.5px] text-slate-500 dark:text-white mt-0.5 tabular-nums">
                {unreadCount > 0 ? `${unreadCount} belum dibuka` : 'Semua sudah ditinjau'}
              </p>
            </div>

            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={toggleSound}
                className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-500 dark:text-white hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                title={soundOn ? 'Matikan bunyi notifikasi' : 'Nyalakan bunyi notifikasi'}
              >
                {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 opacity-60" />}
              </button>

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-500 dark:text-white hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                title="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {unreadCount > 0 && (
            <div className="px-4 py-2 bg-slate-50 dark:bg-[#0e1726] border-b border-slate-100 dark:border-slate-800 flex items-center justify-end">
              <button
                type="button"
                onClick={onMarkAllAsRead}
                className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-slate-600 dark:text-white hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Tandai semua dibaca</span>
              </button>
            </div>
          )}

          {/* List */}
          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
            {notifications.length === 0 ? (
              <div className="px-6 py-10 text-center">
                <Inbox className="w-7 h-7 text-slate-300 dark:text-white mx-auto mb-2" />
                <p className="text-[13px] font-medium text-slate-700 dark:text-white">Belum ada pendaftar baru</p>
                <p className="text-[12px] text-slate-500 dark:text-white mt-1 max-w-[230px] mx-auto leading-relaxed">
                  Daftar akan terisi otomatis saat calon murid baru mengirim pendaftaran.
                </p>
              </div>
            ) : (
              notifications.slice(0, 10).map((item) => {
                const app = item.application;
                const stu = item.student;
                const timeAgo = formatTimeAgo(item.timestamp);
                const initial = (stu?.name || 'C').trim().charAt(0).toUpperCase();

                return (
                  <div
                    key={item.id}
                    className="px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors flex items-start gap-3"
                  >
                    <div className="shrink-0 mt-0.5">
                      {stu?.photo_url ? (
                        <img
                          src={normalizeImageUrl(stu.photo_url)}
                          alt={stu.name}
                          className="w-8 h-8 rounded object-cover border border-slate-200 dark:border-slate-700"
                          referrerPolicy="no-referrer"
                          onError={(e) => handleImageError(e)}
                        />
                      ) : (
                        <div className="w-8 h-8 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-white flex items-center justify-center font-semibold text-xs border border-slate-200 dark:border-slate-700">
                          {initial}
                        </div>
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-semibold text-slate-900 dark:text-white truncate">
                          {stu?.name || 'Calon Murid'}
                        </span>
                        <span className="text-[11px] text-slate-400 dark:text-white whitespace-nowrap tabular-nums">
                          {timeAgo}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 mt-0.5 text-[11.5px] text-slate-500 dark:text-white">
                        <span className="font-mono text-slate-700 dark:text-white tabular-nums">
                          {app.registration_number}
                        </span>
                        <span>&middot;</span>
                        <span className="capitalize">{app.pathway}</span>
                      </div>

                      {item.schoolName && (
                        <div className="text-[11.5px] text-slate-500 dark:text-white truncate mt-0.5">
                          {item.schoolName}
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          onOpenApplicant(app.registration_number);
                          setIsOpen(false);
                        }}
                        className="mt-2 inline-flex items-center gap-1 text-[12px] font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        <span>Buka berkas</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

function formatTimeAgo(timestamp: number): string {
  const diffSec = Math.floor((Date.now() - timestamp) / 1000);
  if (diffSec < 60) return 'Baru saja';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} jam lalu`;
  return `${Math.floor(diffHours / 24)} hr lalu`;
}
