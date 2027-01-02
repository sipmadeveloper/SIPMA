import React, { useState, useRef, useEffect } from 'react';
import {
  User,
  CheckCircle2,
  Clock,
  AlertCircle,
  XCircle,
  FileEdit,
  Printer,
  Bell,
  MapPin,
  FileText,
  School as SchoolIcon,
  HelpCircle,
  ArrowRight,
  ShieldCheck,
  ChevronRight,
  KeyRound,
  Camera,
  Upload,
  Download,
  FileDown,
  Eye,
  ChevronDown,
} from 'lucide-react';
import {
  StudentProfile,
  Application,
  ParentData,
  SchoolOrigin,
  AddressData,
  School,
  Announcement,
} from '../../types/sipma';
import { formatDistanceIndonesian } from '../../utils/geo';
import { normalizeImageUrl, handleImageError, compressAndResizeImage } from '../../utils/imageUrl';
import { downloadElementAsPdf } from '../../utils/pdfGenerator';
import { RegistrationWizard } from './RegistrationWizard';
import { PrintBuktiPendaftaran } from './PrintBuktiPendaftaran';
import { DispensationLetterModal } from './DispensationLetterModal';
import { AcceptanceLetterModal } from './AcceptanceLetterModal';
import { StudentProfileView } from './StudentProfileView';
import { RejectedSchoolSelectionCard } from './RejectedSchoolSelectionCard';
import { useFeedback } from '../../context/FeedbackContext';
import { storageService } from '../../services/storageService';
import { StudentTab } from '../../utils/router';
import {
  MadrasahGeometricOrnament,
  MadrasahStarEmblem,
} from '../common/MadrasahAccent';

interface Props {
  student: StudentProfile;
  application: Application;
  parent?: ParentData | null;
  schoolOrigin?: SchoolOrigin | null;
  address?: AddressData | null;
  school: School;
  announcements: Announcement[];
  onRefresh: () => void;
  activeTab?: StudentTab;
  onTabChange?: (tab: StudentTab) => void;
}

export const StudentDashboard: React.FC<Props> = ({
  student,
  application,
  parent,
  schoolOrigin,
  address,
  school,
  announcements,
  onRefresh,
  activeTab: controlledTab,
  onTabChange,
}) => {
  const { showAlert, showConfirm, showToast, showLoading, hideLoading } = useFeedback();
  const [internalTab, setInternalTab] = useState<StudentTab>('overview');
  const [profileTab, setProfileTab] = useState<'profile' | 'password'>('profile');
  const activeTab = controlledTab !== undefined ? controlledTab : internalTab;

  // Collapsible state for Status Card and Timeline Tracker (auto-closed upon entering account)
  const [isStatusOpen, setIsStatusOpen] = useState<boolean>(false);
  const [isTimelineOpen, setIsTimelineOpen] = useState<boolean>(false);

  // Direct download states without preview
  const [isDownloadingBukti, setIsDownloadingBukti] = useState<boolean>(false);
  const [isDownloadingLetter, setIsDownloadingLetter] = useState<boolean>(false);
  const [isDownloadingDispensationPdf, setIsDownloadingDispensationPdf] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Auto-trigger direct download if user clicked download bukti menu or print tab
  useEffect(() => {
    if (activeTab === 'print' || activeTab === 'download_bukti') {
      setActiveTab('overview');
      handleDirectDownloadBuktiPdf();
    }
  }, [activeTab]);

  // Direct Download Bukti Pendaftaran Word (.doc) fallback
  const handleDirectDownloadBuktiDoc = () => {
    const regSafe = application?.registration_number || student?.registration_number || 'SIPMA';
    const nameSafe = student?.name || 'Calon Siswa';
    const htmlContent = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Bukti Pendaftaran - ${regSafe}</title></head><body><h1>BUKTI PENDAFTARAN RESMI PPDB</h1><p>Nomor Pendaftaran: <b>${regSafe}</b></p><p>Nama Calon Murid: <b>${nameSafe}</b></p><p>NIK: ${student?.nik || '-'}</p><p>NISN: ${student?.nisn || '-'}</p><p>Madrasah Tujuan: <b>${safeSchool?.school_name || '-'}</b></p><p>Jalur: ${(application?.pathway || 'ZONASI').toUpperCase()}</p><p>Status: ${(application?.final_status || 'PROSES').toUpperCase()}</p></body></html>`;
    const blob = new Blob([htmlContent], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Bukti_Pendaftaran_${regSafe}.doc`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Bukti Pendaftaran berhasil diunduh.', 'success');
  };

  // Direct Download Bukti Pendaftaran PDF without preview (always real .pdf)
  const handleDirectDownloadBuktiPdf = async () => {
    setIsDownloadingBukti(true);
    showToast('Menyiapkan berkas Bukti Pendaftaran (PDF)...', 'info');
    try {
      const regSafe = application?.registration_number || student?.registration_number || 'SIPMA';
      const fileName = `Bukti_Pendaftaran_${regSafe}.pdf`;
      const success = await downloadElementAsPdf('sipma-print-sheet', fileName);
      if (success) {
        showToast(`Bukti Pendaftaran (${fileName}) berhasil diunduh.`, 'success');
      } else {
        showToast('Gagal membuat file PDF Bukti Pendaftaran. Silakan coba lagi.', 'error');
      }
    } catch {
      showToast('Gagal membuat file PDF Bukti Pendaftaran. Silakan coba lagi.', 'error');
    } finally {
      setIsDownloadingBukti(false);
    }
  };

  // Direct Download Surat Keterangan Diterima PDF without preview
  const handleDirectDownloadAcceptanceLetter = async () => {
    setIsDownloadingLetter(true);
    showToast('Menyiapkan Surat Keterangan Diterima (PDF)...', 'info');
    try {
      const regSafe = application?.registration_number || student?.registration_number || 'SIPMA';
      const fileName = `Surat_Keterangan_Diterima_${regSafe}.pdf`;
      const success = await downloadElementAsPdf('sipma-acceptance-sheet', fileName);
      if (success) {
        showToast(`Surat Keterangan Diterima (${fileName}) berhasil diunduh.`, 'success');
      } else {
        showToast('Gagal membuat file PDF Surat Keterangan Diterima.', 'error');
      }
    } catch {
      showToast('Gagal memproses berkas Surat Keterangan Diterima.', 'error');
    } finally {
      setIsDownloadingLetter(false);
    }
  };

  // Direct Download Surat Dispensasi PDF without preview
  const handleDirectDownloadDispensationPdf = async () => {
    setIsDownloadingDispensationPdf(true);
    showToast('Menyiapkan dan mengunduh berkas Surat Dispensasi (PDF)...', 'info');
    try {
      const regSafe = application?.registration_number || student?.registration_number || 'SIPMA';
      const fileName = `Surat_Dispensasi_${regSafe}.pdf`;
      const success = await downloadElementAsPdf('sipma-dispensasi-sheet', fileName);
      if (success) {
        showToast(`Surat Dispensasi (${fileName}) berhasil diunduh.`, 'success');
      } else {
        showToast('Gagal membuat file PDF Surat Dispensasi.', 'error');
      }
    } catch {
      showToast('Gagal memproses berkas Surat Dispensasi.', 'error');
    } finally {
      setIsDownloadingDispensationPdf(false);
    }
  };

  const handleDirectPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showAlert('Format Tidak Sesuai', 'Format berkas harus berupa gambar (JPG, PNG, atau WEBP).', 'error');
      return;
    }

    showLoading('Memproses foto...');
    try {
      const compressed = await compressAndResizeImage(file, 600, 600, 0.88);
      const base64Data = compressed.base64;

      const standardFileName = `00_PAS_FOTO_3X4_${student.registration_number || 'REG'}.jpg`;
      const existingDocs = storageService.getDocumentsByRegistration(student.registration_number);
      const fotoDoc = existingDocs.find((d) => d.document_type === 'foto' || d.document_type === 'pas_foto');
      const oldDriveId = fotoDoc?.drive_file_id || '';

      const photoDoc = {
        document_id: fotoDoc ? fotoDoc.document_id : `DOC-FOTO-${Date.now()}`,
        registration_number: student.registration_number,
        student_id: student.student_id || `STD-${Date.now()}`,
        document_type: 'foto' as const,
        document_title: 'Pas Foto 3x4 Calon Murid',
        file_name: standardFileName,
        file_size_kb: Math.round((base64Data.length * 0.75) / 1024),
        file_data_base64: base64Data,
        old_drive_file_id: oldDriveId,
        upload_time: new Date().toISOString(),
        verification_status: 'menunggu' as const,
      };

      storageService.saveDocument(photoDoc, student.name, safeSchool?.school_name, false);
      const uploadRes = await storageService.uploadDocumentToDrive(photoDoc, student.name, safeSchool?.school_name);
      const finalUrl = uploadRes?.file?.thumbnail_url || uploadRes?.file?.drive_url || base64Data;

      const updatedStudent: StudentProfile = {
        ...student,
        photo_url: finalUrl,
      };
      storageService.saveStudentProfile(updatedStudent);

      const curUser = storageService.getCurrentUser();
      if (curUser) {
        storageService.setCurrentUser({ ...curUser, photo_url: finalUrl });
      }

      hideLoading();
      showToast('Pas foto & foto profil akun berhasil diperbarui!', 'success');
      onRefresh();
    } catch (err: any) {
      hideLoading();
      showToast(err?.message || 'Gagal menyimpan foto.', 'error');
    }
  };

  const setActiveTab = (tab: StudentTab) => {
    setInternalTab(tab);
    if (onTabChange) {
      onTabChange(tab);
    }
  };
  const [showDispensationModal, setShowDispensationModal] = useState<boolean>(false);
  const [showAcceptanceModal, setShowAcceptanceModal] = useState<boolean>(false);
  const [isCancellingSchool, setIsCancellingSchool] = useState<boolean>(false);

  const allSchools = storageService.getSchools();
  const safeSchool: School = school || allSchools.find((s) => s.school_id === application.school_id) || allSchools[0] || {
    school_id: application.school_id || '',
    npsn: '',
    school_name: 'Madrasah',
    level: 'MI',
    status: 'active',
    address: '-',
    principal_name: '-',
    village: '',
    district: '',
    city: '',
    province: '',
    latitude: 0,
    longitude: 0,
    radius_zonasi_km: 5,
    zoning_radius_km: 5,
    quota_total: 100,
    quota_zonasi: 50,
    quota_afirmasi: 20,
    quota_prestasi: 20,
    quota_mutasi: 10,
  };

  const [effectivePhotoState, setEffectivePhotoState] = useState<string>(
    student.photo_url || storageService.getCurrentUser()?.photo_url || ''
  );

  useEffect(() => {
    const handleProfileUpdate = (e: any) => {
      const newPhoto = e?.detail?.photo_url;
      if (newPhoto) {
        setEffectivePhotoState(newPhoto);
      }
    };
    window.addEventListener('sipma:user_profile_updated', handleProfileUpdate);
    return () => window.removeEventListener('sipma:user_profile_updated', handleProfileUpdate);
  }, []);

  const currentEffectivePhoto = effectivePhotoState || student.photo_url || storageService.getCurrentUser()?.photo_url || '';

  const handleCancelSchoolChoice = () => {
    if (application.is_locked) {
      showAlert('Pendaftaran Terkunci', 'Pendaftaran Anda telah dikunci dan tidak dapat membatalkan pilihan madrasah.', 'warning');
      return;
    }

    showConfirm(
      'Batalkan Pilihan Madrasah?',
      `Apakah Anda yakin ingin membatalkan pilihan madrasah ${safeSchool.school_name}? Anda dapat memilih kembali madrasah tujuan kapan saja di formulir pendaftaran.`,
      () => {
        try {
          setIsCancellingSchool(true);
          storageService.cancelStudentTargetSchool(student.registration_number);
          showAlert('Pilihan Dibatalkan', 'Pilihan madrasah tujuan berhasil dibatalkan. Silakan pilih madrasah tujuan baru pada formulir pendaftaran.', 'success');
          onRefresh();
        } catch (err: any) {
          showAlert('Gagal Membatalkan Pilihan', err.message || 'Terjadi kesalahan saat membatalkan pilihan madrasah.', 'error');
        } finally {
          setIsCancellingSchool(false);
        }
      },
      {
        confirmLabel: 'Ya, Batalkan Pilihan',
        cancelLabel: 'Tetap di Madrasah Ini',
        type: 'warning',
      }
    );
  };

  const getStatusBadge = () => {
    switch (application.final_status) {
      case 'lulus':
        return {
          label: 'LULUS SELEKSI',
          bg: 'bg-emerald-50 text-emerald-900 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-200 dark:border-emerald-500/30',
          icon: CheckCircle2,
          desc: 'Selamat! Anda dinyatakan LULUS seleksi penerimaan murid baru di madrasah pilihan.',
        };
      case 'ditolak':
        return {
          label: 'BERKAS DITOLAK',
          bg: 'bg-rose-50 text-rose-900 border-rose-200 dark:bg-rose-500/10 dark:text-rose-200 dark:border-rose-500/30',
          icon: XCircle,
          desc: application.verification_notes || 'Mohon maaf, berkas pendaftaran Anda tidak memenuhi kriteria penerimaan madrasah asal.',
        };
      case 'tidak_lulus':
        return {
          label: 'TIDAK LULUS SELEKSI',
          bg: 'bg-rose-50 text-rose-900 border-rose-200 dark:bg-rose-500/10 dark:text-rose-200 dark:border-rose-500/30',
          icon: XCircle,
          desc: 'Mohon maaf, Anda belum memenuhi kuota penerimaan tahun ini. Tetap semangat!',
        };
      case 'terverifikasi':
        return {
          label: 'BERKAS TERVERIFIKASI',
          bg: 'bg-blue-50 text-blue-900 border-blue-200 dark:bg-blue-500/10 dark:text-blue-200 dark:border-blue-500/30',
          icon: ShieldCheck,
          desc: 'Seluruh berkas dan titik koordinat zonasi Anda telah diverifikasi valid oleh panitia.',
        };
      case 'perlu_perbaikan':
        return {
          label: 'PERLU PERBAIKAN BERKAS',
          bg: 'bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-500/10 dark:text-amber-200 dark:border-amber-500/30',
          icon: AlertCircle,
          desc: application.verification_notes || 'Panitia meminta Anda untuk memperbaiki beberapa data/dokumen yang diunggah.',
        };
      case 'submitted':
        return {
          label: 'MENUNGGU VERIFIKASI',
          bg: 'bg-indigo-50 text-indigo-900 border-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-200 dark:border-indigo-500/30',
          icon: Clock,
          desc: 'Pendaftaran Anda telah diterima dan sedang dalam antrean verifikasi berkas oleh panitia.',
        };
      default:
        return {
          label: 'DRAF (BELUM LENGKAP)',
          bg: 'bg-slate-100 text-slate-800 border-slate-300 dark:bg-slate-800/70 dark:text-white dark:border-slate-700',
          icon: Clock,
          desc: 'Silakan lengkapi seluruh tahapan formulir pendaftaran hingga tahap submit final.',
        };
    }
  };

  const statusInfo = getStatusBadge();
  const StatusIcon = statusInfo.icon;

  const isRejected =
    application.verification_status === 'ditolak' ||
    application.final_status === 'ditolak' ||
    (application.final_status === 'tidak_lulus' && application.selection_status === 'tidak_lulus');

  // Timeline steps
  const timelineSteps = [
    { title: 'Pembuatan Akun', status: 'completed' },
    { title: 'Isi Formulir & Zonasi', status: application.final_status !== 'draft' ? 'completed' : 'current' },
    { title: 'Submit Pendaftaran', status: application.final_status !== 'draft' ? 'completed' : 'pending' },
    {
      title: 'Verifikasi Berkas',
      status:
        application.final_status === 'perlu_perbaikan' || isRejected
          ? 'warning'
          : application.final_status === 'terverifikasi' || application.final_status === 'lulus' || application.final_status === 'tidak_lulus'
          ? 'completed'
          : application.final_status === 'submitted'
          ? 'current'
          : 'pending',
    },
    {
      title: 'Seleksi & Pemeringkatan',
      status: application.final_status === 'lulus' || application.final_status === 'tidak_lulus' ? 'completed' : 'pending',
    },
    {
      title: 'Pengumuman Hasil',
      status: application.final_status === 'lulus' || application.final_status === 'tidak_lulus' ? 'completed' : 'pending',
    },
  ];

  if (activeTab === 'form') {
    return (
      <RegistrationWizard
        registrationNumber={student.registration_number}
        onBack={() => {
          setActiveTab('overview');
          onRefresh();
        }}
        onSchoolSelected={() => {
          onRefresh();
        }}
        onFinish={() => {
          setActiveTab('overview');
          onRefresh();
        }}
        onOpenPrint={() => {
          setActiveTab('print');
          onRefresh();
        }}
      />
    );
  }

  if (activeTab === 'profile') {
    return (
      <StudentProfileView
        student={student}
        application={application}
        school={safeSchool}
        initialTab={profileTab}
        onRefresh={onRefresh}
        onBack={() => {
          setProfileTab('profile');
          setActiveTab('overview');
        }}
      />
    );
  }

  if (activeTab === 'print') {
    return (
      <PrintBuktiPendaftaran
        application={application}
        student={student}
        parent={parent}
        schoolOrigin={schoolOrigin}
        address={address}
        school={safeSchool}
        onBack={() => setActiveTab('overview')}
        onTriggerVerification={(regNumber) => {
          window.history.pushState({}, '', `/verify?reg=${encodeURIComponent(regNumber)}`);
          window.dispatchEvent(new PopStateEvent('popstate'));
        }}
      />
    );
  }

  if (activeTab === 'announcements') {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white dark:bg-[#111c2d] hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-white border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold shadow-2xs transition-colors cursor-pointer"
          >
            ← Kembali ke Beranda
          </button>
        </div>
        <div className="bg-white dark:bg-[#111c2d] p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800/80 shadow-xs space-y-3">
          <p className="text-xs text-slate-500 dark:text-white">
            Informasi edaran resmi dari Panitia PPDB Madrasah untuk calon murid baru.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {announcements
              .filter((a) => a.is_published && (a.target_role === 'all' || a.target_role === 'calon_murid'))
              .map((anc) => (
                <div key={anc.announcement_id} className="p-3.5 bg-slate-50/80 dark:bg-[#0e1726] rounded-xl border border-slate-200 dark:border-slate-800 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-bold text-xs sm:text-sm text-slate-900 dark:text-white">{anc.title}</div>
                    <span className="text-[10px] text-slate-500 dark:text-white font-mono shrink-0">{anc.date}</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-white leading-relaxed whitespace-pre-line">{anc.content}</p>
                  <div className="text-[10px] text-emerald-700 dark:text-emerald-400 font-medium pt-1">
                    Diterbitkan oleh: {anc.author_name}
                  </div>
                </div>
              ))}
            {announcements.filter((a) => a.is_published && (a.target_role === 'all' || a.target_role === 'calon_murid')).length === 0 && (
              <div className="col-span-full text-center py-8 text-slate-400 dark:text-white text-xs">
                Belum ada pengumuman terbaru saat ini.
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 w-full overflow-hidden" id="sipma-student-dashboard">
      {/* Institutional Student Portal Header */}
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
        {/* Hidden File Input for direct photo upload & instant sync */}
        <input
          type="file"
          ref={fileInputRef}
          accept="image/*"
          className="hidden"
          onChange={handleDirectPhotoUpload}
        />

        <div className="relative p-5 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-4 min-w-0">
            {/* Student 3x4 Pass Photo Frame */}
            <div className="relative group shrink-0">
              <div
                onClick={() => fileInputRef.current?.click()}
                className="w-20 h-24 sm:w-24 sm:h-28 rounded-lg bg-white border border-white/40 p-0.5 shrink-0 overflow-hidden flex items-center justify-center cursor-pointer transition-colors"
                title="Klik untuk memilih & mengunggah pas foto baru"
              >
                {currentEffectivePhoto ? (
                  <img
                    src={normalizeImageUrl(currentEffectivePhoto)}
                    alt={student.name}
                    className="w-full h-full object-cover rounded-md"
                    referrerPolicy="no-referrer"
                    onError={(e) => handleImageError(e)}
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center text-slate-500 dark:text-white gap-1 p-2 text-center">
                    <User className="w-8 h-8 text-[#065f46]" />
                    <span className="text-[10px] font-medium text-slate-600 dark:text-white leading-tight">3x4 Foto</span>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="absolute -bottom-2 left-1/2 -translate-x-1/2 bg-[#042e24] hover:bg-emerald-950 text-amber-200 text-[10px] font-semibold px-2.5 py-0.5 rounded-md border border-white/25 flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                title="Ganti pas foto calon murid"
              >
                <Camera className="w-2.5 h-2.5" />
                <span>Ubah</span>
              </button>
            </div>

            {/* Student Identity & Metadata */}
            <div className="min-w-0 space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#f3cd6a]">
                <MadrasahStarEmblem className="w-3.5 h-3.5 text-[#f0c65d]" />
                <span>Portal Calon Murid</span>
              </div>
              <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-white leading-tight truncate">
                {student.name}
              </h1>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-emerald-100 tabular-nums">
                <span className="font-mono text-amber-200 font-semibold">
                  {student.registration_number}
                </span>
                {student.nisn && (
                  <>
                    <span className="text-white/30">·</span>
                    <span>
                      NISN <strong className="text-white font-mono">{student.nisn}</strong>
                    </span>
                  </>
                )}
                {safeSchool?.school_name && (
                  <>
                    <span className="text-white/30 hidden md:inline">·</span>
                    <span className="text-white font-medium hidden md:inline">{safeSchool.school_name}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Quick Shortcuts */}
          <div className="flex flex-wrap sm:flex-col items-stretch gap-2 shrink-0 w-full sm:w-auto pt-2 sm:pt-0 border-t sm:border-t-0 border-white/15">
            <button
              type="button"
              onClick={() => setActiveTab('form')}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold rounded-lg transition-colors cursor-pointer"
            >
              <FileEdit className="w-3.5 h-3.5" />
              <span>Formulir Pendaftaran</span>
            </button>
            <button
              type="button"
              onClick={handleDirectDownloadBuktiPdf}
              disabled={isDownloadingBukti}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-100 text-slate-950 text-xs font-semibold rounded-lg border border-white transition-colors cursor-pointer disabled:opacity-60"
              title="Langsung unduh file PDF Bukti Pendaftaran resmi ke perangkat tanpa preview"
            >
              <Download className="w-3.5 h-3.5 text-[#065f46]" />
              <span>{isDownloadingBukti ? 'Mengunduh...' : 'Unduh Bukti (PDF)'}</span>
            </button>
            <button
              type="button"
              onClick={handleDirectDownloadBuktiDoc}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-transparent hover:bg-white/10 text-white text-xs font-medium rounded-lg border border-white/30 transition-colors cursor-pointer"
              title="Langsung unduh berkas Bukti Pendaftaran format Word (.doc) tanpa preview"
            >
              <FileDown className="w-3.5 h-3.5 text-amber-300" />
              <span>Unduh Word (.doc)</span>
            </button>
          </div>
        </div>
      </div>

      {/* Notice if target school has not been selected */}
      {!application.school_id && (
        <div className="p-3 rounded-xl border border-amber-300 dark:border-amber-500/30 bg-amber-50/90 dark:bg-amber-500/10 text-amber-950 dark:text-amber-100 shadow-2xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-amber-500 text-white shadow-2xs shrink-0">
              <AlertCircle className="w-4 h-4" />
            </div>
            <div className="space-y-0.5">
              <h4 className="text-xs font-bold text-amber-900 dark:text-amber-200">
                Pilih Madrasah Tujuan Anda
              </h4>
              <p className="text-[11px] text-amber-800 dark:text-amber-200/80 leading-snug">
                Akun Anda belum terikat ke madrasah mana pun. Silakan buka formulir untuk memilih madrasah tujuan.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('form')}
            className="px-3 py-1.5 bg-amber-700 hover:bg-amber-800 text-white rounded-lg text-xs font-bold shrink-0 transition-colors shadow-2xs cursor-pointer"
          >
            Pilih Madrasah Sekarang →
          </button>
        </div>
      )}

      {/* Auto-Reroute Alert Banner if transferred */}
      {application.is_auto_rerouted && (
        <div className="p-3.5 rounded-xl border border-sky-300 dark:border-sky-500/30 bg-sky-50 dark:bg-sky-500/10 text-sky-950 dark:text-sky-100 shadow-2xs flex flex-col sm:flex-row items-start gap-3">
          <div className="p-2 rounded-lg bg-sky-500 text-white shadow-2xs shrink-0">
            <SchoolIcon className="w-5 h-5" />
          </div>
          <div className="flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] uppercase font-bold tracking-wider text-sky-800 dark:text-sky-300">
                Pemberitahuan Pelimpahan Berkas Otomatis
              </span>
              <span className="px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-sky-200 dark:bg-sky-500/20 text-sky-900 dark:text-sky-200">
                Otomatis Dialihkan ke Kuota Kosong
              </span>
            </div>
            <p className="text-xs font-semibold text-slate-800 dark:text-white leading-snug">
              Berkas dan form data pendaftaran Anda telah otomatis dialihkan ke{' '}
              <strong className="text-sky-900 dark:text-sky-300 font-bold">{safeSchool.school_name}</strong> (Jarak:{' '}
              {formatDistanceIndonesian(application.distance_km)}).
            </p>
            {application.reroute_reason && (
              <p className="text-[10.5px] text-slate-600 dark:text-white italic bg-white/80 dark:bg-[#0e1726]/80 p-2 rounded-lg border border-sky-200 dark:border-sky-500/20">
                &ldquo;{application.reroute_reason}&rdquo;
              </p>
            )}
          </div>
        </div>
      )}

      {/* Acceptance Special Banner if Lulus */}
      {application.final_status === 'lulus' && (
        <div className="relative overflow-hidden p-4 sm:p-5 rounded-xl bg-[#053b2e] text-white border border-emerald-950 flex flex-col md:flex-row items-start md:items-center justify-between gap-3 animate-in fade-in">
          <MadrasahGeometricOrnament
            className="hidden sm:block absolute -right-10 -bottom-14 w-44 h-44 opacity-35"
            position="right"
          />
          <div className="relative flex items-start gap-3">
            <div className="p-2 bg-amber-400 text-slate-950 rounded-lg shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div className="space-y-0.5">
              <div className="text-[11px] font-semibold text-amber-300">
                Pengumuman Kelulusan Resmi
              </div>
              <h3 className="text-sm sm:text-base font-bold text-white">
                Selamat! Anda Dinyatakan LULUS &amp; DITERIMA di {safeSchool.school_name}
              </h3>
              <p className="text-xs text-emerald-100 leading-snug">
                Unduh Surat Keterangan Diterima resmi (PDF) berikut untuk verifikasi berkas fisik dan daftar ulang.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto shrink-0">
            <button
              type="button"
              onClick={handleDirectDownloadAcceptanceLetter}
              disabled={isDownloadingLetter}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-emerald-700 hover:bg-emerald-600 text-white font-bold rounded-lg text-xs shadow-2xs transition-transform active:scale-95 cursor-pointer disabled:opacity-60"
              title="Langsung unduh Surat Keterangan Diterima resmi (PDF) tanpa membuka pratinjau"
            >
              <Download className="w-3.5 h-3.5 text-white" />
              <span>{isDownloadingLetter ? 'Mengunduh PDF...' : 'Unduh Surat Diterima (PDF)'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAcceptanceModal(true)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-white hover:bg-emerald-50 text-emerald-950 font-bold rounded-lg text-xs shadow-2xs transition-transform active:scale-95 cursor-pointer"
              title="Buka pratinjau surat kelulusan"
            >
              <Eye className="w-3.5 h-3.5 text-emerald-700" />
              <span>Lihat Surat</span>
            </button>
          </div>
        </div>
      )}

      {/* Rejected School Manual Selection Card */}
      {isRejected && application.final_status !== 'lulus' && (
        <RejectedSchoolSelectionCard
          application={application}
          currentSchool={safeSchool}
          schools={storageService.getSchools()}
          onTransferred={(_newRegNum, _targetSchool) => {
            onRefresh();
          }}
        />
      )}

      {/* Main Status Notification Card (Collapsible) */}
      <div className={`p-3.5 sm:p-4 rounded-2xl border ${statusInfo.bg} shadow-xs transition-all`}>
        <div
          onClick={() => setIsStatusOpen(!isStatusOpen)}
          className="flex items-center justify-between cursor-pointer select-none gap-2"
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setIsStatusOpen(!isStatusOpen);
            }
          }}
          title={isStatusOpen ? 'Klik untuk menutup rincian status' : 'Klik untuk melihat semua isi status'}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-white/90 dark:bg-slate-900/50 shadow-2xs shrink-0">
              <StatusIcon className="w-4 h-4" />
            </div>
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <span className="text-xs font-medium opacity-80">Status Pendaftaran:</span>
              <span className="text-xs sm:text-sm font-bold truncate">{statusInfo.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsStatusOpen(!isStatusOpen);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-[#0e1726] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-white border border-slate-200/90 dark:border-slate-700 text-xs font-semibold transition-all active:scale-95 cursor-pointer"
              title={isStatusOpen ? 'Klik untuk menutup' : 'Klik untuk melihat semua isi'}
              aria-label={isStatusOpen ? 'Tutup rincian status' : 'Buka rincian status'}
            >
              <span>{isStatusOpen ? 'Tutup' : 'Rincian'}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-slate-500 dark:text-white transition-transform duration-200 ${
                  isStatusOpen ? 'rotate-180' : ''
                }`}
              />
            </button>
          </div>
        </div>

        {isStatusOpen && (
          <div className="pt-3 mt-3 border-t border-black/10 dark:border-white/10 space-y-2.5 animate-in fade-in duration-150">
            <p className="text-xs leading-normal opacity-90">{statusInfo.desc}</p>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {application.final_status === 'lulus' && (
                <button
                  type="button"
                  onClick={handleDirectDownloadAcceptanceLetter}
                  disabled={isDownloadingLetter}
                  title="Langsung unduh berkas Surat Keterangan Diterima (PDF) tanpa preview"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-800 text-white rounded-xl text-xs font-semibold hover:bg-emerald-900 shadow-xs transition-colors cursor-pointer disabled:opacity-60"
                >
                  {isDownloadingLetter ? (
                    <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>{isDownloadingLetter ? 'Mengunduh...' : 'Surat Keterangan Diterima (PDF)'}</span>
                </button>
              )}

              {application.school_id && (
                <button
                  type="button"
                  onClick={handleDirectDownloadDispensationPdf}
                  disabled={isDownloadingDispensationPdf}
                  title="Langsung unduh berkas PDF Surat Permohonan Dispensasi resmi tanpa preview cetak"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-700 text-white rounded-xl text-xs font-semibold hover:bg-emerald-800 transition-colors cursor-pointer disabled:opacity-60 shadow-xs"
                >
                  {isDownloadingDispensationPdf ? (
                    <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>{isDownloadingDispensationPdf ? 'Mengunduh...' : 'Surat Permohonan Dispensasi (PDF)'}</span>
                </button>
              )}
            </div>

            {application.final_status === 'perlu_perbaikan' && (
              <div className="mt-2 pt-2.5 border-t border-amber-200/80 dark:border-amber-500/30 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                  Silakan perbaiki data/dokumen Anda sekarang.
                </span>
                <button
                  type="button"
                  onClick={() => setActiveTab('form')}
                  className="px-3 py-1.5 bg-amber-800 text-white text-xs font-semibold rounded-xl hover:bg-amber-900 transition-colors shadow-xs cursor-pointer"
                >
                  Perbaiki Berkas
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Progress Timeline Tracker (Collapsible) */}
      <div className="bg-white dark:bg-[#111c2d] p-3.5 sm:p-4 rounded-2xl border border-slate-200 dark:border-slate-800/80 shadow-sm transition-all">
        <div
          onClick={() => setIsTimelineOpen(!isTimelineOpen)}
          className="flex items-center justify-between cursor-pointer select-none gap-2"
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setIsTimelineOpen(!isTimelineOpen);
            }
          }}
          title={isTimelineOpen ? 'Klik untuk menutup alur progres' : 'Klik untuk melihat semua isi alur progres'}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <h3 className="font-display text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
              Alur & Progres Penerimaan Murid
            </h3>
            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums hidden sm:inline">
              · {timelineSteps.filter((s) => s.status === 'completed').length}/{timelineSteps.length} tahap selesai
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsTimelineOpen(!isTimelineOpen);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-[#0e1726] hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-white border border-slate-300 dark:border-slate-700 text-xs font-semibold transition-all active:scale-95 cursor-pointer"
              title={isTimelineOpen ? 'Klik untuk menutup' : 'Klik untuk melihat semua isi'}
              aria-label={isTimelineOpen ? 'Tutup alur progres' : 'Buka alur progres'}
            >
              <span>{isTimelineOpen ? 'Tutup' : 'Lihat Progres'}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-slate-600 dark:text-white transition-transform duration-200 ${
                  isTimelineOpen ? 'rotate-180' : ''
                }`}
              />
            </button>
          </div>
        </div>

        {isTimelineOpen && (
          <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800 animate-in fade-in duration-150">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {timelineSteps.map((step, idx) => (
                <div
                  key={step.title}
                  className={`p-3 rounded-xl border text-left relative flex flex-col justify-between space-y-1 min-w-0 overflow-hidden ${
                    step.status === 'completed'
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-950 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-200'
                      : step.status === 'current'
                      ? 'bg-blue-50 border-blue-300 text-blue-950 dark:bg-blue-500/10 dark:border-blue-500/30 dark:text-blue-200'
                      : step.status === 'warning'
                      ? 'bg-amber-50 border-amber-300 text-amber-950 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-200'
                      : 'bg-slate-100/80 border-slate-300 text-slate-700 dark:bg-[#0e1726] dark:border-slate-800 dark:text-white'
                  }`}
                >
                  <div className="text-[11px] font-mono font-bold opacity-80 tabular-nums">0{idx + 1}</div>
                  <div className="text-xs font-semibold leading-snug break-words">{step.title}</div>
                  <div className="text-[11px] font-medium">
                    {step.status === 'completed'
                      ? 'Selesai'
                      : step.status === 'current'
                      ? 'Sedang Berjalan'
                      : step.status === 'warning'
                      ? 'Perlu Perbaikan'
                      : 'Menunggu'}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Registration Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Card 1: Jalur & Madrasah */}
        <div className="bg-white dark:bg-[#111c2d] p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800/80 space-y-3 flex flex-col justify-between">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-xs">
                <div className="p-1.5 rounded-lg bg-slate-100 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-slate-200 dark:border-emerald-500/20">
                  <SchoolIcon className="w-4 h-4" />
                </div>
                <span>Madrasah Pilihan</span>
              </div>
              {application.school_id && !application.is_locked && (
                <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
                  Dapat Diubah
                </span>
              )}
            </div>

            {application.school_id ? (
              <>
                <div className="font-display text-base font-bold text-slate-950 dark:text-white leading-snug">{safeSchool.school_name}</div>
                <div className="text-xs text-slate-600 dark:text-white leading-normal line-clamp-2">{safeSchool.address}</div>
                {application.second_school_id && (
                  <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-600 dark:text-white">
                    Pilihan ke-2 (Cadangan):{' '}
                    <strong className="text-amber-700 dark:text-amber-300">
                      {allSchools.find((s) => s.school_id === application.second_school_id)?.school_name || application.second_school_id}
                    </strong>
                    {application.second_choice_status === 'declined' && (
                      <span className="ml-1 text-slate-500 dark:text-white">(Ditolak)</span>
                    )}
                  </div>
                )}

                {!application.is_locked && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setActiveTab('form')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <FileEdit className="w-3.5 h-3.5" />
                      <span>Ganti Madrasah</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCancelSchoolChoice}
                      disabled={isCancellingSchool}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white dark:bg-transparent hover:bg-rose-50 dark:hover:bg-rose-500/10 text-rose-700 dark:text-rose-400 border border-rose-300 dark:border-rose-500/30 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                      <span>{isCancellingSchool ? 'Membatalkan...' : 'Batalkan Pilihan'}</span>
                    </button>
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="text-xs font-semibold text-amber-700 dark:text-amber-300">Belum Memilih Madrasah</div>
                <div className="text-xs text-slate-600 dark:text-white">Silakan tentukan madrasah tujuan pada formulir pendaftaran.</div>
                <button
                  type="button"
                  onClick={() => setActiveTab('form')}
                  className="mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                >
                  <SchoolIcon className="w-3.5 h-3.5" />
                  <span>Pilih Madrasah Sekarang</span>
                </button>
              </>
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
            <span className="text-slate-600 dark:text-white">Kategori Jalur</span>
            <span className="font-semibold text-slate-950 dark:text-white capitalize">
              Jalur {application.pathway || 'zonasi'}
            </span>
          </div>
        </div>

        {/* Card 2: Zonasi & Jarak */}
        <div className="bg-white dark:bg-[#111c2d] p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800/80 space-y-3 flex flex-col justify-between">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-xs">
              <div className="p-1.5 rounded-lg bg-slate-100 dark:bg-sky-500/10 text-slate-700 dark:text-sky-400 border border-slate-200 dark:border-sky-500/20">
                <MapPin className="w-4 h-4" />
              </div>
              <span>Hasil Perhitungan Zonasi</span>
            </div>
            <div className="font-display text-2xl font-bold text-slate-950 dark:text-white tabular-nums pt-1">
              {application.school_id ? formatDistanceIndonesian(application.distance_km) : '-'}
            </div>
            <div className="text-xs text-slate-600 dark:text-white">
              {application.school_id ? (
                <>Radius maksimal zonasi <strong className="text-slate-950 dark:text-white font-semibold tabular-nums">{application.max_distance_km} km</strong></>
              ) : (
                <span>Tentukan madrasah untuk hitung radius zonasi</span>
              )}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
            <span className="text-slate-600 dark:text-white">Status Zonasi</span>
            <span
              className={`font-semibold ${
                !application.school_id
                  ? 'text-slate-600 dark:text-white'
                  : application.zoning_status === 'memenuhi'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-700 dark:text-rose-400'
              }`}
            >
              {!application.school_id ? 'Menunggu' : application.zoning_status === 'memenuhi' ? 'Memenuhi Syarat' : 'Di Luar Radius'}
            </span>
          </div>
        </div>

        {/* Card 3: Dokumen & Verifikasi */}
        <div className="bg-white dark:bg-[#111c2d] p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800/80 space-y-3 flex flex-col justify-between">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-xs">
              <div className="p-1.5 rounded-lg bg-slate-100 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-slate-200 dark:border-amber-500/20">
                <FileText className="w-4 h-4" />
              </div>
              <span>Kelengkapan Berkas</span>
            </div>
            <div className="font-display text-base font-bold text-slate-950 dark:text-white pt-1">
              {application.final_status === 'draft' ? 'Formulir Belum Lengkap' : 'Berkas Terkirim'}
            </div>
            <div className="text-xs text-slate-600 dark:text-white leading-normal">
              Tersimpan aman di Cloud Database PPDB
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
            <span className="text-slate-600 dark:text-white">Verifikasi Panitia</span>
            <span className="font-semibold text-slate-950 dark:text-white capitalize">
              {application.verification_status ? application.verification_status.replace('_', ' ') : 'Menunggu'}
            </span>
          </div>
        </div>
      </div>

      {/* Announcements Widget */}
      <div className="bg-white dark:bg-[#111c2d] p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800/80 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <Bell className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            <span>Pengumuman &amp; Informasi Penting</span>
          </h3>
        </div>

        <div className="space-y-2.5">
          {announcements
            .filter((a) => a.is_published && (a.target_role === 'all' || a.target_role === 'calon_murid'))
            .map((anc) => (
              <div
                key={anc.announcement_id}
                className="p-3 bg-[#FAFBF9] dark:bg-[#0e1726] rounded-lg border border-slate-200 dark:border-slate-800 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="font-bold text-xs text-slate-950 dark:text-white">{anc.title}</div>
                  <span className="text-[11px] text-slate-500 dark:text-white font-mono tabular-nums shrink-0">{anc.date}</span>
                </div>
                <p className="text-xs text-slate-700 dark:text-white leading-relaxed">{anc.content}</p>
                <div className="text-[11px] text-slate-600 dark:text-white">
                  Oleh: {anc.author_name}
                </div>
              </div>
            ))}
        </div>
      </div>

      {/* Dispensation Letter Modal */}
      {showDispensationModal && (
        <DispensationLetterModal
          isOpen={showDispensationModal}
          student={student}
          parent={parent}
          schoolOrigin={schoolOrigin}
          school={safeSchool}
          address={address}
          application={application}
          reason={application?.dispensation_reason}
          onClose={() => setShowDispensationModal(false)}
        />
      )}

      {/* Official Acceptance Letter Modal (PDF Only) */}
      {showAcceptanceModal && (
        <AcceptanceLetterModal
          isOpen={showAcceptanceModal}
          student={student}
          parent={parent}
          schoolOrigin={schoolOrigin}
          school={safeSchool}
          address={address}
          application={application}
          onClose={() => setShowAcceptanceModal(false)}
        />
      )}

      {/* Offscreen background sheets for instant direct PDF download without preview */}
      <div className="fixed -left-[9999px] top-0 opacity-0 pointer-events-none w-[850px] overflow-hidden" aria-hidden="true">
        <PrintBuktiPendaftaran
          application={application}
          student={student}
          parent={parent}
          schoolOrigin={schoolOrigin}
          address={address}
          school={safeSchool}
          sheetId="sipma-print-sheet"
          onBack={() => {}}
        />
        <DispensationLetterModal
          sheetOnly={true}
          sheetId="sipma-dispensasi-sheet"
          student={student}
          parent={parent}
          schoolOrigin={schoolOrigin}
          school={safeSchool}
          address={address}
          application={application}
          reason={application?.dispensation_reason}
          onClose={() => {}}
        />
        {application.final_status === 'lulus' && (
          <AcceptanceLetterModal
            isOpen={true}
            student={student}
            parent={parent}
            schoolOrigin={schoolOrigin}
            school={safeSchool}
            address={address}
            application={application}
            onClose={() => {}}
          />
        )}
      </div>
    </div>
  );
};
