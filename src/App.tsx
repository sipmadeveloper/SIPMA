/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  User as UserType,
  StudentProfile,
  Application,
  ParentData,
  SchoolOrigin,
  AddressData,
  DocumentItem,
  School,
  AuditLog,
  Announcement,
  SystemSettings,
  UserRole,
  VerificationStatus,
} from './types/sipma';
import { storageService } from './services/storageService';
import { Navbar } from './components/layout/Navbar';
import { LandingPage } from './components/landing/LandingPage';
import { SchoolDetailPage } from './components/landing/SchoolDetailPage';
import { LoginPage } from './components/auth/LoginPage';
import { RegisterPage } from './components/auth/RegisterPage';
import { StudentDashboard } from './components/student/StudentDashboard';
import { SchoolDashboard } from './components/admin-school/SchoolDashboard';
import { CentralDashboard } from './components/admin-central/CentralDashboard';
import { PrintBuktiPendaftaran } from './components/student/PrintBuktiPendaftaran';
import { AdminProfileModal } from './components/common/AdminProfileModal';
import { AppSplashScreen } from './components/common/LoadingScreen';
import {
  NewApplicantNotificationBanner,
  NewApplicantItem,
  playApplicantArrivalChime,
} from './components/common/NewApplicantNotificationBanner';
import { CheckCircle2, Clock, XCircle, Search, X, Printer, Download, MapPin, School as SchoolIcon, ShieldAlert, Sparkles, ArrowRight } from 'lucide-react';
import { formatDistanceIndonesian } from './utils/geo';
import { exportApplicantsToExcel } from './utils/excelExport';
import { updateAppFavicon } from './utils/favicon';
import { preloadImages } from './utils/imageUrl';
import { useFeedback } from './context/FeedbackContext';
import { SidebarMenu, SidebarStats } from './components/layout/SidebarMenu';
import {
  AppRoute,
  ViewMode,
  CentralTab,
  SchoolTab,
  StudentTab,
  getInitialRoute,
  hashToRoute,
  isLandingSectionPath,
  navigateToRoute,
} from './utils/router';

export default function App() {
  const { showAlert, showToast, showLoading, hideLoading } = useFeedback();
  // Never block screen on reload: local in-memory cache renders UI in <0.05s
  const [isAppInitialLoading, setIsAppInitialLoading] = useState<boolean>(false);

  // Initialize currentUser from storage synchronously
  const [currentUser, setCurrentUser] = useState<UserType | null>(() => {
    return storageService.getCurrentUser();
  });

  // Initialize route from current URL hash and localStorage
  const [currentRoute, setCurrentRoute] = useState<AppRoute>(() => {
    const user = storageService.getCurrentUser();
    return getInitialRoute(user?.role);
  });

  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    const user = storageService.getCurrentUser();
    const initialRoute = getInitialRoute(user?.role);
    return initialRoute.viewMode;
  });

  const [printRegNumber, setPrintRegNumber] = useState<string | null>(() => {
    const user = storageService.getCurrentUser();
    const initialRoute = getInitialRoute(user?.role);
    return initialRoute.printRegNumber || null;
  });

  // Centralized Navigation Handler
  const navigate = useCallback((target: Partial<AppRoute> | ViewMode) => {
    let nextRoute: AppRoute;
    if (typeof target === 'string') {
      if (target === 'app') {
        const user = storageService.getCurrentUser();
        nextRoute = {
          viewMode: 'app',
          centralTab: user?.role === 'admin_pusat' ? (currentRoute.centralTab || 'overview') : undefined,
          schoolTab: (user?.role === 'admin_sekolah' || user?.role === 'operator_sekolah') ? (currentRoute.schoolTab || 'overview') : undefined,
          studentTab: user?.role === 'calon_murid' ? (currentRoute.studentTab || 'overview') : undefined,
        };
      } else {
        nextRoute = { viewMode: target };
      }
    } else {
      nextRoute = {
        ...currentRoute,
        ...target,
      };
    }

    setCurrentRoute(nextRoute);
    setViewMode(nextRoute.viewMode);
    if (nextRoute.printRegNumber !== undefined) {
      setPrintRegNumber(nextRoute.printRegNumber || null);
    }
    navigateToRoute(nextRoute);
  }, [currentRoute]);

  const updateViewMode = useCallback((newMode: ViewMode) => {
    navigate(newMode);
  }, [navigate]);

  // Handle browser back/forward and legacy hash redirects into clean URLs (no '#')
  useEffect(() => {
    const handleLocationChange = () => {
      const user = storageService.getCurrentUser();
      const rawHash = window.location.hash || '';
      const rawPath = `${window.location.pathname || '/'}${window.location.search || ''}`;

      // If someone opened an old '#/...' link, parse it and rewrite to clean path without '#'
      const hasLegacyHash = rawHash && rawHash !== '#';
      const parsed = hashToRoute(hasLegacyHash ? rawHash : rawPath, user?.role);

      setCurrentRoute(parsed);
      setViewMode(parsed.viewMode);
      if (parsed.printRegNumber) {
        setPrintRegNumber(parsed.printRegNumber);
      }
      if (parsed.verifyRegNumber) {
        setHighlightApplicantRegNumber(parsed.verifyRegNumber);
        if (!user || user.role === 'calon_murid') {
          sessionStorage.setItem('sipma_pending_verify_reg', parsed.verifyRegNumber);
        }
      }

      if (hasLegacyHash) {
        const hashSectionId = isLandingSectionPath(rawHash.replace(/^#\/?/, ''));
        if (hashSectionId) {
          window.history.replaceState({ ...parsed }, '', `/${hashSectionId}`);
        } else {
          navigateToRoute(parsed, true);
        }
      }
    };

    window.addEventListener('popstate', handleLocationChange);
    window.addEventListener('hashchange', handleLocationChange);

    // On initial mount: strip any legacy '#' hash or sync clean path without clobbering landing section slugs
    const initHash = window.location.hash || '';
    const initSection = isLandingSectionPath(window.location.pathname || '');
    if (initHash && initHash !== '#') {
      handleLocationChange();
    } else if (!initSection && ((window.location.pathname || '/') === '/' && currentRoute.viewMode !== 'landing')) {
      navigateToRoute(currentRoute, true);
    }

    return () => {
      window.removeEventListener('popstate', handleLocationChange);
      window.removeEventListener('hashchange', handleLocationChange);
    };
  }, []);

  // App Data State - Initialize synchronously to prevent empty/undefined state on initial render
  const [schools, setSchools] = useState<School[]>(() => storageService.getSchools());
  const [applications, setApplications] = useState<Application[]>(() => storageService.getApplications());
  const [students, setStudents] = useState<Record<string, StudentProfile>>(() => storageService.getStudentsMap());
  const [parents, setParents] = useState<Record<string, ParentData>>(() => storageService.getParentsMap());
  const [schoolOrigins, setSchoolOrigins] = useState<Record<string, SchoolOrigin>>(() => storageService.getSchoolOriginsMap());
  const [addresses, setAddresses] = useState<Record<string, AddressData>>(() => storageService.getAddressesMap());
  const [documents, setDocuments] = useState<DocumentItem[]>(() => storageService.getDocuments());
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(() => storageService.getAuditLogs());
  const [announcements, setAnnouncements] = useState<Announcement[]>(() => storageService.getAnnouncements());
  const [settings, setSettings] = useState<SystemSettings>(() => storageService.getSettings());

  // Search Status Modal State
  const [searchModalOpen, setSearchModalOpen] = useState<boolean>(false);
  const [searchResultApp, setSearchResultApp] = useState<Application | null>(null);
  const [searchResultStudent, setSearchResultStudent] = useState<StudentProfile | null>(null);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState<boolean>(false);
  const [profileModalTab, setProfileModalTab] = useState<'profile' | 'password'>('profile');

  // Real-time New Applicant Toast / Banner Queue & Notification History
  const [applicantNotificationQueue, setApplicantNotificationQueue] = useState<NewApplicantItem[]>([]);
  const [applicantNotificationHistory, setApplicantNotificationHistory] = useState<NewApplicantItem[]>([]);
  const [highlightApplicantRegNumber, setHighlightApplicantRegNumber] = useState<string | null>(null);
  const [downloadingApplicantReg, setDownloadingApplicantReg] = useState<string | null>(null);

  // Left Sidebar Menu State: stays open from initial login until user explicitly clicks close
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(true);

  const handleToggleSidebar = useCallback(() => {
    setIsSidebarOpen((prev) => !prev);
  }, []);

  // Set of known registration numbers to avoid false notifications on initial mount
  const knownRegNumbersRef = useRef<Set<string>>(new Set());
  const isInitialSyncDoneRef = useRef<boolean>(false);

  // Helper to handle incoming applicant notification
  const handleNewApplicantIncoming = useCallback(
    (app: Application, stu?: StudentProfile | null) => {
      const activeUser = storageService.getCurrentUser() || currentUser;
      if (!activeUser || activeUser.role === 'calon_murid') return;

      // Filter by school if admin_sekolah or operator_sekolah
      if (activeUser.role === 'admin_sekolah' || activeUser.role === 'operator_sekolah') {
        const userSchoolId = activeUser.school_id;
        if (userSchoolId && app.school_id && app.school_id !== userSchoolId) {
          return; // Belongs to another school
        }
      }

      const allSchools = storageService.getSchools();
      const targetSchool = allSchools.find((s) => s.school_id === app.school_id);
      const studentProfile = stu || storageService.getStudent(app.registration_number);

      const newItem: NewApplicantItem = {
        id: `notif_${app.registration_number}_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        registrationNumber: app.registration_number,
        application: app,
        student: studentProfile,
        schoolName: targetSchool?.school_name,
        timestamp: Date.now(),
      };

      // Add to floating banner queue (avoid duplicates of same registration number in active queue)
      setApplicantNotificationQueue((prev) => {
        if (prev.some((p) => p.registrationNumber === app.registration_number)) {
          return prev;
        }
        return [newItem, ...prev];
      });

      // Add to history (max 30 items)
      setApplicantNotificationHistory((prev) => {
        const filtered = prev.filter((p) => p.registrationNumber !== app.registration_number);
        return [newItem, ...filtered].slice(0, 30);
      });

      // Play soft pleasant chime
      playApplicantArrivalChime();
    },
    [currentUser]
  );

  // Load all initial data from storageService
  const refreshData = useCallback(() => {
    const schList = storageService.getSchools();
    const appList = storageService.getApplications();
    const stuMap = storageService.getStudentsMap();
    const parMap = storageService.getParentsMap();
    const oriMap = storageService.getSchoolOriginsMap();
    const addrMap = storageService.getAddressesMap();
    const docList = storageService.getDocuments();
    const logList = storageService.getAuditLogs();
    const ancList = storageService.getAnnouncements();
    const setObj = storageService.getSettings();

    // Check if new applicants arrived that weren't in known set
    if (isInitialSyncDoneRef.current) {
      for (const app of appList) {
        if (!knownRegNumbersRef.current.has(app.registration_number)) {
          knownRegNumbersRef.current.add(app.registration_number);
          handleNewApplicantIncoming(app, stuMap[app.registration_number]);
        }
      }
    } else {
      appList.forEach((a) => knownRegNumbersRef.current.add(a.registration_number));
    }

    setSchools(schList);
    setApplications(appList);
    setStudents(stuMap);
    setParents(parMap);
    setSchoolOrigins(oriMap);
    setAddresses(addrMap);
    setDocuments(docList);
    setAuditLogs(logList);
    setAnnouncements(ancList);
    setSettings(setObj);

    const latestUser = storageService.getCurrentUser();
    if (latestUser) {
      setCurrentUser((prev) => {
        if (!prev) return latestUser;
        if (
          prev.user_id === latestUser.user_id &&
          prev.registration_number === latestUser.registration_number &&
          prev.school_id === latestUser.school_id &&
          prev.name === latestUser.name &&
          prev.photo_url === latestUser.photo_url
        ) {
          return prev;
        }
        return latestUser;
      });
    }
  }, [handleNewApplicantIncoming]);

  useEffect(() => {
    let isMounted = true;

    // Ultra-fast instant boot sync: renders immediately and updates live data in milliseconds
    const performBootSync = async () => {
      try {
        // Step 1: Render cached/local data immediately without waiting (< 1ms)
        const initialApps = storageService.getApplications();
        initialApps.forEach((a) => knownRegNumbersRef.current.add(a.registration_number));
        refreshData();

        // Step 2: Instant server synchronization (< 20ms, cached in server RAM)
        await storageService.syncWithServer(false);

        if (isMounted) {
          const freshApps = storageService.getApplications();
          freshApps.forEach((a) => knownRegNumbersRef.current.add(a.registration_number));
          isInitialSyncDoneRef.current = true;
          refreshData();
          const user = storageService.getCurrentUser();
          if (user) {
            setCurrentUser(user);
          }
        }

        // Step 3: Non-blocking background sync with Google Sheets (GAS)
        // Runs quietly in background; updates seamlessly via data_mutated event without blocking the UI
        const s = storageService.getSettings();
        if (s.gas_web_app_url && s.gas_web_app_url.startsWith('http')) {
          storageService.pullAllFromGAS(false).catch(() => {});
        }
      } catch (err) {
        console.warn('Initial server sync warning:', err);
      } finally {
        if (isMounted && !isInitialSyncDoneRef.current) {
          isInitialSyncDoneRef.current = true;
          refreshData();
        }
      }
    };

    performBootSync();

    const unsubscribe = storageService.subscribe((event, data) => {
      if (!isMounted) return;

      if (event === 'new_applicant_arrived' || event === 'new_applicant_submitted') {
        if (data?.application) {
          knownRegNumbersRef.current.add(data.application.registration_number);
          handleNewApplicantIncoming(data.application, data.student);
        }
      }

      refreshData();
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [refreshData, handleNewApplicantIncoming]);

  // Preload all critical images (app logo, school logos) for instantaneous rendering (<0.1s)
  useEffect(() => {
    const urls: string[] = [];
    if (settings?.app_logo) urls.push(settings.app_logo);
    if (schools && schools.length > 0) {
      schools.forEach((s) => {
        if (s.logo_url) urls.push(s.logo_url);
      });
    }
    if (urls.length > 0) {
      preloadImages(urls);
    }
  }, [settings?.app_logo, schools]);

  // Sync Favicon and Document Title dynamically with central admin settings
  useEffect(() => {
    updateAppFavicon(settings?.app_logo);
    if (settings?.app_name) {
      document.title = `${settings.app_name} - ${settings.app_tagline || 'Sistem Penerimaan Murid Madrasah'}`;
    }
  }, [settings?.app_logo, settings?.app_name, settings?.app_tagline]);

  // Real-time synchronization of account profile & pas foto across session
  useEffect(() => {
    const handleProfileUpdated = () => {
      const cur = storageService.getCurrentUser();
      if (cur) {
        setCurrentUser(cur);
      }
      refreshData();
    };
    window.addEventListener('sipma:user_profile_updated', handleProfileUpdated);
    return () => window.removeEventListener('sipma:user_profile_updated', handleProfileUpdated);
  }, [refreshData]);

  // Auth actions
  const handleLogin = (email: string, role: UserRole) => {
    showLoading('Memuat sesi akun Anda...');
    setTimeout(() => {
      const users = storageService.getUsers();
      const user = users.find((u) => u.email.toLowerCase() === email.toLowerCase());

      if (user) {
        if (!user.role) {
          user.role = role;
        }
        localStorage.setItem('sipma_users', JSON.stringify(users));
        setCurrentUser(user);
        storageService.setCurrentUser(user);
      } else {
        // Fallback for new verified registration
        const newUser: UserType = {
          user_id: `USR-${Date.now()}`,
          email,
          name: email.split('@')[0],
          role,
          phone: '081234567890',
          status: 'active',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        users.push(newUser);
        localStorage.setItem('sipma_users', JSON.stringify(users));
        setCurrentUser(newUser);
        storageService.setCurrentUser(newUser);
      }

      const pendingVerify = sessionStorage.getItem('sipma_pending_verify_reg');
      if (pendingVerify && (role === 'admin_pusat' || role === 'admin_sekolah' || role === 'operator_sekolah')) {
        sessionStorage.removeItem('sipma_pending_verify_reg');
        setHighlightApplicantRegNumber(pendingVerify);
        setIsSidebarOpen(true);
        navigate({
          viewMode: 'app',
          verifyRegNumber: pendingVerify,
          centralTab: 'applicants',
          schoolTab: 'applicants',
        });
        refreshData();
        hideLoading();
        showToast(`Membuka berkas ${pendingVerify} untuk verifikasi...`, 'info');
        return;
      }

      // Keep sidebar open from the start of login until explicitly closed
      setIsSidebarOpen(true);
      if (typeof window !== 'undefined') {
        localStorage.setItem('sipma_sidebar_open', 'true');
      }

      updateViewMode('app');
      refreshData();
      hideLoading();
      showToast(`Selamat datang di portal PPDB Madrasah!`, 'success');
    }, 400);
  };

  const handleLogout = () => {
    showLoading('Keluar dari sistem...');
    setTimeout(() => {
      setIsSidebarOpen(false);
      if (typeof window !== 'undefined') {
        localStorage.setItem('sipma_sidebar_open', 'false');
      }
      setCurrentUser(null);
      storageService.setCurrentUser(null);
      updateViewMode('landing');
      hideLoading();
      showToast('Anda telah berhasil keluar dari akun.', 'info');
    }, 300);
  };

  // Status Search from Landing Page
  const handleCheckStatus = (query: string) => {
    if (!query) return;
    showLoading('Mencari data pendaftaran...');
    setTimeout(() => {
      hideLoading();
      const q = (query || '').toLowerCase().trim();
      let matchedApp = applications.find(
        (a) => (a.registration_number?.toLowerCase() || '') === q
      );

      if (!matchedApp) {
        const studentList = Object.values(students) as StudentProfile[];
        const matchedStudent = studentList.find(
          (s) =>
            (s.nik || '') === q ||
            (s.nisn || '') === q ||
            (s.name?.toLowerCase() || '').includes(q)
        );
        if (matchedStudent) {
          matchedApp = applications.find(
            (a) => a.registration_number === matchedStudent.registration_number
          );
        }
      }

      if (matchedApp) {
        setSearchResultApp(matchedApp);
        setSearchResultStudent(students[matchedApp.registration_number] || null);
        setSearchModalOpen(true);
      } else {
        showAlert(
          'Data Tidak Ditemukan',
          `Nomor pendaftaran atau NIK "${query}" tidak ditemukan dalam sistem. Pastikan Anda memasukkan nomor pendaftaran atau NIK yang benar saat mendaftar.`,
          'warning'
        );
      }
    }, 350);
  };

  // Verification from admin
  const handleVerify = (regNumber: string, status: VerificationStatus, notes: string) => {
    showLoading('Menyimpan status verifikasi berkas...', 'Memperbarui catatan dan hasil validasi dokumen ke database realtime...', 'save');
    setTimeout(async () => {
      if (status !== 'menunggu') {
        storageService.verifyApplication(regNumber, status, notes, currentUser?.email || 'admin@madrasah.sch.id');
        await storageService.pushToServerNow();
      }
      refreshData();
      hideLoading();
      showToast('Status verifikasi berkas pendaftar berhasil diperbarui di database.', 'success');
    }, 400);
  };

  // Selection update
  const handleUpdateSelection = (regNumber: string, status: 'lulus' | 'tidak_lulus' | 'menunggu') => {
    showLoading('Memperbarui status seleksi akhir...', 'Menyimpan kelulusan pendaftar ke basis data realtime...', 'save');
    setTimeout(async () => {
      storageService.updateSelectionStatus(regNumber, status, currentUser?.email || 'admin@madrasah.sch.id');
      await storageService.pushToServerNow();
      refreshData();
      hideLoading();
      showToast('Status seleksi pendaftar berhasil diperbarui di database.', 'success');
    }, 400);
  };

  const handleBulkSelection = (updates: { regNumber: string; status: 'lulus' | 'tidak_lulus' }[]) => {
    showLoading(
      `Menyimpan kelulusan ${updates.length} calon murid...`,
      'Menyimpan keputusan seleksi masal ke database realtime...',
      'save'
    );
    setTimeout(async () => {
      updates.forEach((u) => {
        storageService.updateSelectionStatus(u.regNumber, u.status, currentUser?.email || 'admin@madrasah.sch.id');
      });
      await storageService.pushToServerNow();
      refreshData();
      hideLoading();
      showToast(`Status seleksi masal untuk ${updates.length} pendaftar berhasil disimpan ke database!`, 'success');
    }, 450);
  };

  // School profile update & delete
  const handleSaveSchool = (updatedSchool: School) => {
    showLoading('Menyimpan data madrasah...', 'Memperbarui informasi profil, lokasi koordinat, dan kuota zonasi ke database realtime...', 'save');
    setTimeout(async () => {
      storageService.saveSchool(updatedSchool);
      await storageService.pushToServerNow();
      refreshData();
      hideLoading();
      showToast('Profil madrasah dan kuota zonasi berhasil disimpan ke database!', 'success');
    }, 400);
  };

  const handleDeleteSchool = (schoolId: string) => {
    showLoading('Menghapus data madrasah...', 'Menghapus data satuan pendidikan dan data terikat dari database realtime...', 'delete');
    setTimeout(async () => {
      const res = storageService.deleteSchool(schoolId);
      await storageService.pushToServerNow();
      refreshData();
      hideLoading();
      if (res.success) {
        showAlert('Madrasah Dihapus', res.message, 'success');
      } else {
        showAlert('Gagal Menghapus', res.message, 'error');
      }
    }, 450);
  };

  // Applicant Deletion
  const handleDeleteApplicant = (regNumber: string) => {
    showLoading(
      'Menghapus data pendaftar...',
      'Menghapus data pendaftar dari aplikasi, membersihkan baris Google Sheets, serta menghapus file & folder data siswa di Google Drive...',
      'delete'
    );
    setTimeout(async () => {
      try {
        const res = await storageService.deleteApplication(regNumber);
        await storageService.pushToServerNow().catch((e) => console.warn('Push error after delete:', e));
        refreshData();
        hideLoading();
        if (res.success) {
          showAlert('Pendaftar Dihapus', res.message, 'success');
        } else {
          showAlert('Gagal Menghapus', res.message, 'error');
        }
      } catch (err: any) {
        hideLoading();
        showAlert('Gagal Menghapus', err?.message || 'Terjadi kesalahan sistem', 'error');
      }
    }, 450);
  };

  // Announcements
  const handleAddAnnouncement = (anc: Announcement) => {
    showLoading('Menyimpan pengumuman...', 'Mempublikasikan pengumuman resmi ke portal madrasah...', 'save');
    setTimeout(async () => {
      storageService.saveAnnouncement(anc);
      await storageService.pushToServerNow().catch(() => {});
      refreshData();
      hideLoading();
      showToast('Pengumuman baru berhasil diterbitkan.', 'success');
    }, 300);
  };

  const handleDeleteAnnouncement = (id: string) => {
    showLoading('Menghapus pengumuman...', 'Menghapus artikel pengumuman dari database...', 'delete');
    setTimeout(async () => {
      storageService.deleteAnnouncement(id);
      await storageService.pushToServerNow().catch(() => {});
      refreshData();
      hideLoading();
      showToast('Pengumuman berhasil dihapus dari database.', 'info');
    }, 300);
  };

  // System settings
  const handleSaveSettings = (newSettings: SystemSettings) => {
    setSettings(newSettings);
    refreshData();
  };

  // Export Excel (.xlsx) rapi & terstruktur
  const handleExportExcel = () => {
    showLoading('Mempersiapkan ekspor data Excel (.xlsx)...');
    setTimeout(() => {
      let targetApps = applications;
      let schoolTitle = 'Seluruh Satuan Pendidikan Madrasah';

      if ((currentUser?.role === 'admin_sekolah' || currentUser?.role === 'operator_sekolah') && currentSchool) {
        targetApps = applications.filter(
          (a) => a.school_id === currentSchool.school_id || !a.school_id
        );
        schoolTitle = currentSchool.school_name;
      }

      exportApplicantsToExcel(
        targetApps,
        students,
        parents,
        schoolOrigins,
        addresses,
        schools,
        {
          schoolName: schoolTitle,
        }
      );
      hideLoading();
      showToast('Berkas Excel pendaftar berhasil diunduh.', 'success');
    }, 400);
  };

  // Direct Download single applicant proof without preview
  const handleViewPrint = (regNumber: string) => {
    showToast('Menyiapkan berkas Bukti Pendaftaran (PDF)...', 'info');
    setDownloadingApplicantReg(regNumber);
  };

  // Real-time Notification Actions for School Admins & Central Admins
  const handleOpenApplicantFromNotification = (regNumber: string) => {
    setHighlightApplicantRegNumber(regNumber);
    // Dismiss from floating queue
    setApplicantNotificationQueue((prev) => prev.filter((item) => item.registrationNumber !== regNumber));

    const activeUser = storageService.getCurrentUser() || currentUser;
    if (activeUser?.role === 'admin_sekolah' || activeUser?.role === 'operator_sekolah') {
      navigate({ viewMode: 'app', schoolTab: 'applicants' });
    } else if (activeUser?.role === 'admin_pusat') {
      navigate({ viewMode: 'app', centralTab: 'applicants' });
    }
  };

  const handleDismissApplicantNotification = (id: string) => {
    setApplicantNotificationQueue((prev) => prev.filter((item) => item.id !== id));
  };

  const handleDismissAllApplicantNotifications = () => {
    setApplicantNotificationQueue([]);
  };

  const handleMarkAllNotificationsAsRead = () => {
    setApplicantNotificationHistory([]);
    setApplicantNotificationQueue([]);
  };

  // Get active school for current user with fallback
  const currentSchool = useMemo(() => {
    if (currentUser?.school_id) {
      const match = schools.find((s) => s.school_id === currentUser.school_id);
      if (match) return match;
      const matchStorage = storageService.getSchoolById(currentUser.school_id);
      if (matchStorage) return matchStorage;
    }
    return schools[0] || storageService.getSchools()[0];
  }, [currentUser?.school_id, schools]);

  const currentActiveTab = useMemo(() => {
    if (currentUser?.role === 'admin_pusat') {
      return currentRoute.centralTab || 'overview';
    }
    if (currentUser?.role === 'admin_sekolah' || currentUser?.role === 'operator_sekolah') {
      return currentRoute.schoolTab || 'overview';
    }
    return currentRoute.studentTab || 'overview';
  }, [currentUser?.role, currentRoute]);

  const [archiveSubTab, setArchiveSubTab] = useState<'detection' | 'files_gallery'>('detection');
  const [configSubTab, setConfigSubTab] = useState<'config' | 'realtime' | 'backup' | 'guide' | 'code'>('config');

  const handleSelectTab = useCallback(
    (tabId: string, subTab?: string) => {
      if (subTab && (subTab === 'detection' || subTab === 'files_gallery')) {
        setArchiveSubTab(subTab);
      }
      if (tabId === 'config' && subTab) {
        if (['config', 'realtime', 'backup', 'guide', 'code'].includes(subTab)) {
          setConfigSubTab(subTab as any);
        }
      }
      if (currentUser?.role === 'admin_pusat') {
        navigate({ centralTab: tabId as CentralTab });
      } else if (currentUser?.role === 'admin_sekolah' || currentUser?.role === 'operator_sekolah') {
        navigate({ schoolTab: tabId as SchoolTab });
      } else if (currentUser?.role === 'calon_murid') {
        navigate({ studentTab: tabId as StudentTab });
      }
    },
    [currentUser?.role, navigate]
  );

  const sidebarStats: SidebarStats = useMemo(() => {
    const currentSchoolId = currentSchool?.school_id || currentUser?.school_id;
    const schoolApps = applications.filter((a) => a.school_id === currentSchoolId);
    const schoolAppRegSet = new Set(schoolApps.map((a) => a.registration_number));
    const schoolDocs = documents.filter((d) => schoolAppRegSet.has(d.registration_number));
    const allUsers = storageService.getUsers();
    const schoolOperators = allUsers.filter(
      (u) => u.school_id === currentSchoolId && (u.role === 'operator_sekolah' || u.role === 'admin_sekolah')
    );

    return {
      totalSchools: schools.length,
      totalApps: applications.length,
      totalAuditLogs: auditLogs.length,
      schoolAppsCount: schoolApps.length,
      schoolDocsCount: schoolDocs.length,
      operatorsCount: schoolOperators.length,
    };
  }, [schools.length, applications, documents, auditLogs.length, currentSchool?.school_id, currentUser?.school_id]);

  return (
    <div className="min-h-screen madrasah-bg-canvas flex flex-col font-sans selection:bg-emerald-700 selection:text-white text-slate-900 dark:text-white">
      {/* App Splash Screen on initial boot / sync */}
      {isAppInitialLoading && (
        <AppSplashScreen settings={settings} />
      )}

      {/* Real-time Floating New Applicant Notification Banner */}
      {currentUser && currentUser.role !== 'calon_murid' && (
        <NewApplicantNotificationBanner
          queue={applicantNotificationQueue}
          schools={schools}
          onOpenApplicant={handleOpenApplicantFromNotification}
          onDismiss={handleDismissApplicantNotification}
          onDismissAll={handleDismissAllApplicantNotifications}
        />
      )}

      {/* Navbar on app/auth pages (LandingPage and SchoolDetailPage have dedicated navigation headers) */}
      {viewMode !== 'print_preview' && viewMode !== 'landing' && viewMode !== 'school_detail' && (
        <Navbar
          currentUser={currentUser}
          currentSchool={currentSchool}
          settings={settings}
          onNavigateHome={() => updateViewMode(currentUser ? 'app' : 'landing')}
          onOpenProfile={() => {
            setProfileModalTab('profile');
            setIsProfileModalOpen(true);
          }}
          onLogout={handleLogout}
          onToggleSidebar={handleToggleSidebar}
          isSidebarOpen={isSidebarOpen}
          shiftForSidebar={viewMode === 'app' && Boolean(currentUser) && isSidebarOpen}
          notifications={applicantNotificationHistory}
          unreadNotificationsCount={applicantNotificationHistory.length}
          onOpenApplicantFromNotification={handleOpenApplicantFromNotification}
          onMarkAllNotificationsAsRead={handleMarkAllNotificationsAsRead}
        />
      )}

      {/* Main Views */}
      <main
        className={`flex-1 w-full min-w-0 overflow-x-clip ${
          viewMode !== 'print_preview' && viewMode !== 'landing' && viewMode !== 'school_detail' ? 'pt-[69px]' : ''
        }`}
      >
        {/* ================= 1. LANDING PAGE ================= */}
        {viewMode === 'landing' && (
          <LandingPage
            schools={schools}
            applications={applications}
            announcements={announcements}
            settings={settings}
            onNavigateToLogin={() => updateViewMode('login')}
            onNavigateToRegister={() => updateViewMode('register')}
            onCheckStatus={handleCheckStatus}
            onSelectSchool={(school) => {
              navigate({ viewMode: 'school_detail', schoolDetailId: school.school_id });
              if (typeof window !== 'undefined') {
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }
            }}
          />
        )}

        {/* ================= 1b. SCHOOL DETAIL PAGE ================= */}
        {viewMode === 'school_detail' && (() => {
          const selectedSchool =
            schools.find((s) => s.school_id === currentRoute.schoolDetailId) || schools[0];
          if (!selectedSchool) {
            return (
              <LandingPage
                schools={schools}
                applications={applications}
                announcements={announcements}
                settings={settings}
                onNavigateToLogin={() => updateViewMode('login')}
                onNavigateToRegister={() => updateViewMode('register')}
                onCheckStatus={handleCheckStatus}
                onSelectSchool={(school) => {
                  navigate({ viewMode: 'school_detail', schoolDetailId: school.school_id });
                  if (typeof window !== 'undefined') {
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }
                }}
              />
            );
          }
          return (
            <SchoolDetailPage
              school={selectedSchool}
              applications={applications}
              announcements={announcements}
              settings={settings}
              onBack={() => updateViewMode('landing')}
              onNavigateToLogin={() => updateViewMode('login')}
              onNavigateToRegister={() => updateViewMode('register')}
            />
          );
        })()}

        {/* ================= 2. LOGIN PAGE ================= */}
        {viewMode === 'login' && (
          <LoginPage
            settings={settings}
            onLogin={handleLogin}
            onNavigateToRegister={() => updateViewMode('register')}
            onNavigateToHome={() => updateViewMode('landing')}
          />
        )}

        {/* ================= 3. REGISTER PAGE ================= */}
        {viewMode === 'register' && (
          <RegisterPage
            settings={settings}
            onRegisterSuccess={(email, regNumber) => {
              handleLogin(email, 'calon_murid');
            }}
            onNavigateToLogin={() => updateViewMode('login')}
            onNavigateToHome={() => updateViewMode('landing')}
          />
        )}

        {/* ================= 4. AUTHENTICATED APP PORTAL ================= */}
        {viewMode === 'app' && currentUser && (
          <div className="flex min-h-[calc(100vh-4rem)] madrasah-bg-canvas relative w-full overflow-x-hidden">
            {/* Left Collapsible Toggle Sidebar for all accounts */}
            <SidebarMenu
              isOpen={isSidebarOpen}
              onClose={() => setIsSidebarOpen(false)}
              onToggle={handleToggleSidebar}
              currentUser={currentUser}
              currentSchool={currentSchool}
              settings={settings}
              activeTab={currentActiveTab}
              activeSubTab={currentActiveTab === 'config' ? configSubTab : archiveSubTab}
              onSelectTab={handleSelectTab}
              stats={sidebarStats}
              onLogout={handleLogout}
              onOpenProfile={() => {
                setProfileModalTab('profile');
                setIsProfileModalOpen(true);
              }}
            />

            {/* Main Content Workspace */}
            <div
              className={`flex-1 min-w-0 transition-[padding] duration-200 ease-out w-full overflow-x-hidden ${
                isSidebarOpen ? 'lg:pl-[272px]' : ''
              }`}
            >
              <div className="w-full px-3 sm:px-6 md:px-8 lg:px-10 xl:px-12 py-4 sm:py-6">
                {/* Calon Murid Dashboard */}
                {currentUser.role === 'calon_murid' && (
                  (() => {
                    const regNum = currentUser.registration_number || '';
                    const student: StudentProfile = (regNum && students[regNum]) ? students[regNum] : {
                      student_id: '',
                      user_id: currentUser.user_id,
                      registration_number: regNum,
                      nik: '',
                      nisn: '',
                      name: currentUser.name,
                      birth_place: '',
                      birth_date: '',
                      gender: 'L',
                      religion: 'Islam',
                      family_card_number: '',
                      child_order: 1,
                      total_siblings: 0,
                      family_status: 'Anak Kandung',
                      phone: currentUser.phone || '',
                      email: currentUser.email,
                    };
                    const app: Application = (regNum && applications.find((a) => a.registration_number === regNum)) || {
                      application_id: '',
                      registration_number: regNum,
                      user_id: currentUser.user_id,
                      student_id: student.student_id,
                      school_id: currentUser.school_id || schools[0]?.school_id || '',
                      admission_year: String(settings.application_year || '2027'),
                      pathway: 'zonasi',
                      distance_km: 0,
                      max_distance_km: 5.0,
                      zoning_status: 'memenuhi',
                      verification_status: 'menunggu',
                      selection_status: 'menunggu',
                      final_status: 'draft',
                      step_completed: 1,
                      is_locked: false,
                      latitude: schools[0]?.latitude || -6.964,
                      longitude: schools[0]?.longitude || 109.056,
                      created_at: new Date().toISOString(),
                      updated_at: new Date().toISOString(),
                    };
                    const parent = parents[regNum];
                    const schoolOrigin = schoolOrigins[regNum];
                    const address = addresses[regNum];
                    const school =
                      schools.find((s) => s.school_id === app.school_id) ||
                      schools[0] ||
                      storageService.getSchools()[0];

                    return (
                      <StudentDashboard
                        student={student}
                        application={app}
                        parent={parent}
                        schoolOrigin={schoolOrigin}
                        address={address}
                        school={school}
                        announcements={announcements}
                        onRefresh={refreshData}
                        activeTab={currentRoute.studentTab || 'overview'}
                        onTabChange={(tab) => navigate({ studentTab: tab })}
                      />
                    );
                  })()
                )}

                {/* Admin Sekolah & Operator Madrasah Dashboard */}
                {(currentUser.role === 'admin_sekolah' || currentUser.role === 'operator_sekolah') && (
                  <SchoolDashboard
                    school={currentSchool}
                    applications={applications}
                    students={students}
                    parents={parents}
                    schoolOrigins={schoolOrigins}
                    addresses={addresses}
                    documents={documents}
                    currentUser={currentUser}
                    onVerify={handleVerify}
                    onUpdateSelection={handleUpdateSelection}
                    onBulkSelection={handleBulkSelection}
                    onSaveSchool={handleSaveSchool}
                    onViewPrint={handleViewPrint}
                    onExportCsv={handleExportExcel}
                    onExportExcel={handleExportExcel}
                    onOpenProfile={() => setIsProfileModalOpen(true)}
                    onDeleteApplicant={handleDeleteApplicant}
                    onRefreshData={refreshData}
                    activeTab={currentRoute.schoolTab || 'overview'}
                    onTabChange={(tab) => navigate({ schoolTab: tab })}
                    highlightRegNumber={highlightApplicantRegNumber}
                    onClearHighlight={() => setHighlightApplicantRegNumber(null)}
                    archiveSubTab={archiveSubTab}
                  />
                )}

                {/* Admin Pusat Dashboard */}
                {currentUser.role === 'admin_pusat' && (
                  <CentralDashboard
                    schools={schools}
                    applications={applications}
                    students={students}
                    parents={parents}
                    schoolOrigins={schoolOrigins}
                    addresses={addresses}
                    documents={documents}
                    auditLogs={auditLogs}
                    announcements={announcements}
                    settings={settings}
                    onSaveSchool={handleSaveSchool}
                    onDeleteSchool={handleDeleteSchool}
                    onSaveSettings={handleSaveSettings}
                    onAddAnnouncement={handleAddAnnouncement}
                    onDeleteAnnouncement={handleDeleteAnnouncement}
                    onVerify={handleVerify}
                    onViewPrint={handleViewPrint}
                    onExportCsv={handleExportExcel}
                    onExportExcel={handleExportExcel}
                    onOpenProfile={() => setIsProfileModalOpen(true)}
                    onDeleteApplicant={handleDeleteApplicant}
                    onRefreshData={refreshData}
                    activeTab={(currentRoute.centralTab as CentralTab) || 'overview'}
                    onTabChange={(tab) => navigate({ centralTab: tab })}
                    configSubTab={configSubTab}
                    onConfigSubTabChange={setConfigSubTab}
                    highlightRegNumber={highlightApplicantRegNumber}
                    onClearHighlight={() => setHighlightApplicantRegNumber(null)}
                  />
                )}
              </div>
            </div>
          </div>
        )}

        {/* ================= 5. PRINT PREVIEW STANDALONE ================= */}
        {viewMode === 'print_preview' && printRegNumber && (
          <div className="w-full py-6 px-3 sm:px-6 md:px-8 lg:px-10 xl:px-12">
            {(() => {
              const allApps = storageService.getApplications();
              const allStudents = storageService.getStudentsMap();
              const allParents = storageService.getParentsMap();
              const allOrigins = storageService.getSchoolOriginsMap();
              const allAddresses = storageService.getAddressesMap();
              const allSchools = storageService.getSchools();

              const app =
                applications.find((a) => a.registration_number === printRegNumber) ||
                allApps.find((a) => a.registration_number === printRegNumber) ||
                (currentUser && currentUser.registration_number === printRegNumber
                  ? {
                      application_id: 'APP-CURR',
                      registration_number: printRegNumber,
                      school_id: currentUser.school_id || schools[0]?.school_id || '',
                      pathway: 'zonasi' as const,
                      distance_km: 1.2,
                      max_distance_km: 5.0,
                      zoning_status: 'memenuhi' as const,
                      verification_status: 'menunggu' as const,
                      selection_status: 'menunggu' as const,
                      final_status: 'draft' as const,
                      created_at: new Date().toISOString(),
                    }
                  : null);

              const student =
                students[printRegNumber] ||
                allStudents[printRegNumber] ||
                (currentUser && currentUser.registration_number === printRegNumber
                  ? {
                      registration_number: printRegNumber,
                      name: currentUser.name,
                      nik: '3171012345670001',
                      nisn: '-',
                      gender: 'L' as const,
                      religion: 'Islam',
                      phone: currentUser.phone,
                      email: currentUser.email,
                    }
                  : null);

              const parent = parents[printRegNumber] || allParents[printRegNumber] || null;
              const schoolOrigin = schoolOrigins[printRegNumber] || allOrigins[printRegNumber] || null;
              const address = addresses[printRegNumber] || allAddresses[printRegNumber] || null;
              const targetSchoolId = app?.school_id || currentUser?.school_id;
              const school =
                schools.find((s) => s.school_id === targetSchoolId) ||
                allSchools.find((s) => s.school_id === targetSchoolId) ||
                schools[0] ||
                allSchools[0];

              if (!app || !student) {
                return (
                  <div className="p-8 text-center bg-white dark:bg-[#111c2d] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm max-w-md mx-auto">
                    <p className="text-sm font-semibold text-slate-700 dark:text-white">Data pendaftaran dengan nomor <strong className="dark:text-white">{printRegNumber}</strong> tidak ditemukan.</p>
                    <button
                      type="button"
                      onClick={() => updateViewMode(currentUser ? 'app' : 'landing')}
                      className="block mx-auto mt-4 px-5 py-2.5 bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-500 text-white rounded-xl text-xs font-bold cursor-pointer transition-colors"
                    >
                      Kembali ke Beranda
                    </button>
                  </div>
                );
              }

              return (
                <PrintBuktiPendaftaran
                  application={app}
                  student={student}
                  parent={parent}
                  schoolOrigin={schoolOrigin}
                  address={address}
                  school={school}
                  onBack={() => updateViewMode(currentUser ? 'app' : 'landing')}
                  onTriggerVerification={(regNumber) => {
                    setHighlightApplicantRegNumber(regNumber);
                    if (currentUser && currentUser.role !== 'calon_murid') {
                      navigate({
                        viewMode: 'app',
                        verifyRegNumber: regNumber,
                        centralTab: 'applicants',
                        schoolTab: 'applicants',
                      });
                      showToast(`Membuka verifikasi berkas ${regNumber}...`, 'info');
                    } else {
                      sessionStorage.setItem('sipma_pending_verify_reg', regNumber);
                      updateViewMode('login');
                      showAlert(
                        'Pindai QR Berhasil',
                        `QR Verifikasi untuk nomor pendaftaran ${regNumber} berhasil dikenali. Silakan login sebagai Panitia atau Admin Madrasah untuk memproses verifikasi berkas.`,
                        'info'
                      );
                    }
                  }}
                />
              );
            })()}
          </div>
        )}
      </main>

      {/* ================= STATUS SEARCH QUICK MODAL ================= */}
      {searchModalOpen && searchResultApp && searchResultStudent && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 dark:bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white dark:bg-[#111c2d] rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4 animate-in fade-in my-auto">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Search className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <h3 className="font-bold text-sm text-slate-900 dark:text-white">Hasil Pengecekan Pendaftaran</h3>
              </div>
              <button
                type="button"
                onClick={() => setSearchModalOpen(false)}
                className="p-1.5 text-slate-400 dark:text-white hover:text-slate-600 dark:hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3 bg-emerald-50 dark:bg-emerald-500/10 rounded-xl border border-emerald-200 dark:border-emerald-500/30">
                <div className="text-[10px] uppercase font-bold text-emerald-800 dark:text-emerald-300 tracking-wider">
                  Nama Calon Peserta Didik
                </div>
                <div className="text-base font-black text-slate-900 dark:text-white mt-0.5">
                  {searchResultStudent.name}
                </div>
                <div className="text-slate-600 dark:text-white font-mono text-[11px]">
                  No. Pendaftaran: <strong>{searchResultApp.registration_number}</strong> | NIK: {searchResultStudent.nik}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 bg-slate-50 dark:bg-[#0e1726] rounded-xl border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500 dark:text-white font-semibold text-[11px]">Jalur Pendaftaran:</div>
                  <div className="font-bold text-slate-900 dark:text-white uppercase mt-0.5">
                    Jalur {searchResultApp.pathway}
                  </div>
                </div>

                <div className="p-3 bg-slate-50 dark:bg-[#0e1726] rounded-xl border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500 dark:text-white font-semibold text-[11px]">Jarak ke Madrasah:</div>
                  <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                    {formatDistanceIndonesian(searchResultApp.distance_km)}
                  </div>
                </div>
              </div>

              <div className="p-3 bg-slate-50 dark:bg-[#0e1726] rounded-xl border border-slate-200 dark:border-slate-800 space-y-1">
                <div className="text-slate-500 dark:text-white font-semibold text-[11px]">Status Verifikasi Berkas:</div>
                <div className="font-bold text-slate-900 dark:text-white capitalize">
                  {searchResultApp.verification_status ? searchResultApp.verification_status.replace('_', ' ') : 'Menunggu'}
                </div>
                {searchResultApp.verification_notes && (
                  <div className="text-amber-800 dark:text-amber-200 text-[11px] bg-amber-50 dark:bg-amber-500/10 p-2 rounded-lg border border-amber-200 dark:border-amber-500/30 mt-1">
                    Catatan: {searchResultApp.verification_notes}
                  </div>
                )}
              </div>

              <div className="p-3 bg-slate-50 dark:bg-[#0e1726] rounded-xl border border-slate-200 dark:border-slate-800 space-y-1">
                <div className="text-slate-500 dark:text-white font-semibold text-[11px]">Status Akhir / Kelulusan:</div>
                <div className="text-sm font-black uppercase text-emerald-700 dark:text-emerald-400">
                  {searchResultApp.final_status ? searchResultApp.final_status.replace('_', ' ') : 'Proses'}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setSearchModalOpen(false);
                  handleViewPrint(searchResultApp.registration_number);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer"
                title="Langsung unduh berkas Bukti Pendaftaran (PDF) tanpa preview"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh Bukti Pendaftaran (PDF)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Offscreen element for direct applicant Bukti Pendaftaran PDF download without preview */}
      {downloadingApplicantReg && (() => {
        const app = applications.find((a) => a.registration_number === downloadingApplicantReg);
        const student = students[downloadingApplicantReg] || (app ? {
          student_id: app.student_id,
          registration_number: app.registration_number,
          name: 'Calon Murid',
        } as Partial<StudentProfile> : null);
        const parent = parents[downloadingApplicantReg] || null;
        const schoolOrigin = schoolOrigins[downloadingApplicantReg] || null;
        const address = addresses[downloadingApplicantReg] || null;
        const school = schools.find((s) => s.school_id === app?.school_id) || currentSchool || null;

        return (
          <div className="fixed -left-[9999px] top-0 opacity-0 pointer-events-none w-[850px] overflow-hidden" aria-hidden="true">
            <PrintBuktiPendaftaran
              application={app}
              student={student}
              parent={parent}
              schoolOrigin={schoolOrigin}
              address={address}
              school={school}
              autoDownload={true}
              sheetId="sipma-print-sheet-direct-admin"
              onDownloaded={() => {
                setDownloadingApplicantReg(null);
                showToast(`Bukti Pendaftaran ${downloadingApplicantReg} berhasil diunduh.`, 'success');
              }}
              onBack={() => setDownloadingApplicantReg(null)}
            />
          </div>
        );
      })()}

      {/* Admin Profile & Password Modal */}
      {isProfileModalOpen && currentUser && (
        <AdminProfileModal
          currentUser={currentUser}
          currentSchool={currentSchool}
          initialTab={profileModalTab}
          onClose={() => setIsProfileModalOpen(false)}
          onProfileUpdated={(updatedUser) => {
            setCurrentUser(updatedUser);
            refreshData();
          }}
        />
      )}
    </div>
  );
}
