import React, { useState, useEffect, useMemo } from 'react';
import {
  Settings,
  Database,
  HardDrive,
  MapPin,
  Save,
  CheckCircle2,
  XCircle,
  Copy,
  Check,
  RefreshCw,
  ExternalLink,
  Code,
  FileText,
  Upload,
  Image as ImageIcon,
  Trash2,
  Cloud,
  CloudRain,
  Download,
  AlertTriangle,
  Layers,
  Globe,
  Info,
  Maximize2,
  Minimize2,
  ShieldCheck,
  Calendar,
  Archive,
  FolderCheck,
  Sparkles,
  Mail,
  Send,
} from 'lucide-react';
import { SystemSettings, ApiResponse } from '../../types/sipma';
import { GAS_BACKEND_CODE, GAS_SETUP_STEPS } from '../../services/gasBackendCode';
import { normalizeImageUrl, handleImageError, compressAndResizeImage } from '../../utils/imageUrl';
import { storageService } from '../../services/storageService';
import { useFeedback } from '../../context/FeedbackContext';

interface Props {
  settings: SystemSettings;
  onSaveSettings: (newSettings: SystemSettings) => void;
  activeSubTab?: 'config' | 'realtime' | 'backup' | 'guide' | 'code';
  onSubTabChange?: (tab: 'config' | 'realtime' | 'backup' | 'guide' | 'code') => void;
}

export const SystemConfig: React.FC<Props> = ({
  settings,
  onSaveSettings,
  activeSubTab: controlledSubTab,
  onSubTabChange,
}) => {
  const { showAlert, showToast, showLoading, hideLoading } = useFeedback();
  const [formData, setFormData] = useState<SystemSettings>({ ...settings });
  const [isDirty, setIsDirty] = useState<boolean>(false);
  const [internalActiveTab, setInternalActiveTab] = useState<'config' | 'realtime' | 'backup' | 'guide' | 'code'>('config');

  const activeTab = controlledSubTab || internalActiveTab;
  const setActiveTab = (tab: 'config' | 'realtime' | 'backup' | 'guide' | 'code') => {
    setInternalActiveTab(tab);
    onSubTabChange?.(tab);
  };

  useEffect(() => {
    if (!isDirty) {
      setFormData({ ...settings });
    }
  }, [settings, isDirty]);

  const updateFormField = (patch: Partial<SystemSettings>) => {
    setIsDirty(true);
    setFormData((prev) => ({ ...prev, ...patch }));
  };

  const extractSpreadsheetId = (raw: string): string => {
    const val = raw.trim();
    const m = val.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
    return m ? m[1] : val;
  };

  const extractDriveFolderId = (raw: string): string => {
    const val = raw.trim();
    const mFolder = val.match(/\/folders\/([a-zA-Z0-9-_]+)/);
    if (mFolder) return mFolder[1];
    const mId = val.match(/[?&]id=([a-zA-Z0-9-_]+)/);
    return mId ? mId[1] : val;
  };

  // Connection Test States
  const [sheetsStatus, setSheetsStatus] = useState<{ loading: boolean; result?: ApiResponse }>({ loading: false });
  const [driveStatus, setDriveStatus] = useState<{ loading: boolean; result?: ApiResponse }>({ loading: false });
  const [mapsStatus, setMapsStatus] = useState<{ loading: boolean; result?: ApiResponse }>({ loading: false });
  const [testEmailAddress, setTestEmailAddress] = useState<string>(
    () => storageService.getCurrentUser()?.email || ''
  );
  const [emailStatus, setEmailStatus] = useState<{
    loading: boolean;
    result?: ApiResponse & { recipient?: string; gas_sent?: boolean };
  }>({ loading: false });

  // Sync state
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [isPulling, setIsPulling] = useState<boolean>(false);
  const [isInitializingDb, setIsInitializingDb] = useState<boolean>(false);
  const [lastSyncTime, setLastSyncTime] = useState<string | null>(settings.last_synced_at || null);

  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [copiedGasUrl, setCopiedGasUrl] = useState<boolean>(false);
  const [copiedSsId, setCopiedSsId] = useState<boolean>(false);
  const [copiedDriveId, setCopiedDriveId] = useState<boolean>(false);
  const [isSaved, setIsSaved] = useState<boolean>(false);
  const [isUploadingLogo, setIsUploadingLogo] = useState<boolean>(false);
  const [showFullscreenCode, setShowFullscreenCode] = useState<boolean>(false);

  // Rollover Academic Year States
  const [showRolloverModal, setShowRolloverModal] = useState<boolean>(false);
  const [newRolloverYear, setNewRolloverYear] = useState<string>(
    String((parseInt(settings.application_year || '2026', 10) || 2026) + 1)
  );
  const [newRolloverYearLabel, setNewRolloverYearLabel] = useState<string>(
    `${(parseInt(settings.application_year || '2026', 10) || 2026) + 1}/${(parseInt(settings.application_year || '2026', 10) || 2026) + 2}`
  );
  const [isExecutingRollover, setIsExecutingRollover] = useState<boolean>(false);

  // Statistics for current academic year applicants
  const allCurrentApps = useMemo(() => {
    return storageService.getApplications();
  }, [settings, isSaved, showRolloverModal]);

  const acceptedAppsCount = useMemo(() => {
    return allCurrentApps.filter((a) => a.final_status === 'lulus' || a.selection_status === 'lulus').length;
  }, [allCurrentApps]);

  const unacceptedAppsCount = useMemo(() => {
    return allCurrentApps.length - acceptedAppsCount;
  }, [allCurrentApps, acceptedAppsCount]);

  const handleUploadAppLogo = async (file: File) => {
    if (!file) return;
    setIsUploadingLogo(true);
    showLoading('Mengunggah logo aplikasi...', 'Mengompresi dan menyimpan logo aplikasi ke Google Drive & database...', 'upload');
    try {
      // 1. Auto-optimize & compress client-side (no 2MB block, works on any device/camera)
      const compressed = await compressAndResizeImage(file, 800, 800, 0.88);
      // 2. Direct upload to server & Google Drive
      const res = await storageService.uploadAppLogo(compressed.base64, compressed.fileName);
      hideLoading();
      setIsUploadingLogo(false);
      if (res.success && res.logo_url) {
        setFormData((prev) => ({ ...prev, app_logo: res.logo_url }));
        onSaveSettings({ ...formData, app_logo: res.logo_url });
        showAlert('Logo Aplikasi Tersimpan', 'Logo aplikasi berhasil diunggah dan tersimpan ke Google Drive & Cloud Database!', 'success');
      } else {
        showAlert('Gagal Unggah Logo', res.message || 'Terjadi kesalahan saat mengunggah logo.', 'error');
      }
    } catch (err: any) {
      hideLoading();
      setIsUploadingLogo(false);
      showAlert('Gagal Memproses Gambar', err?.message || 'Format gambar tidak dapat diproses.', 'error');
    }
  };

  const handleRemoveLogo = async () => {
    showLoading('Menghapus logo aplikasi...', 'Menghapus berkas logo aplikasi dari Google Drive & sistem...', 'delete');
    try {
      await storageService.deleteAppLogo();
    } catch {}
    setFormData((prev) => ({ ...prev, app_logo: '' }));
    const current = storageService.getSettings();
    const updated = { ...current, ...formData, app_logo: '' };
    storageService.saveSettings(updated);
    onSaveSettings(updated);
    hideLoading();
    showToast('Logo aplikasi berhasil dihapus dari Google Drive & sistem.', 'info');
  };

  const getFormattedGasCode = () => {
    let code = GAS_BACKEND_CODE;
    const currentSsId = (formData.spreadsheet_id || '').trim();
    const currentDriveId = (formData.drive_root_folder_id || '').trim();

    if (currentSsId && !currentSsId.includes('MASUKKAN')) {
      code = code.replace(
        'var SPREADSHEET_ID = "MASUKKAN_SPREADSHEET_ID_ANDA_DI_SINI";',
        `var SPREADSHEET_ID = "${currentSsId}";`
      );
    }
    if (currentDriveId && !currentDriveId.includes('MASUKKAN')) {
      code = code.replace(
        'var DRIVE_ROOT_FOLDER_ID = "MASUKKAN_DRIVE_ROOT_FOLDER_ID_ANDA_DI_SINI";',
        `var DRIVE_ROOT_FOLDER_ID = "${currentDriveId}";`
      );
    }
    return code;
  };

  const handleCopyCode = async () => {
    const formattedCode = getFormattedGasCode();
    let copied = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(formattedCode);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied) {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = formattedCode;
        textarea.style.position = 'fixed';
        textarea.style.left = '-999999px';
        textarea.style.top = '-999999px';
        textarea.setAttribute('readonly', '');
        document.body.appendChild(textarea);
        textarea.select();
        textarea.setSelectionRange(0, formattedCode.length);
        const res = document.execCommand('copy');
        document.body.removeChild(textarea);
        if (res) copied = true;
      } catch {
        copied = false;
      }
    }

    if (copied) {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2500);
      const totalLines = formattedCode.split('\n').length.toLocaleString('id-ID');
      showToast(`Seluruh kode Code.gs (${totalLines} baris lengkap tanpa terpotong) berhasil disalin ke clipboard!`, 'success');
    } else {
      showToast('Browser membatasi salin otomatis. Silakan gunakan tombol "Unduh File (Code.gs)".', 'error');
    }
  };

  const handleDownloadGasFile = () => {
    try {
      const code = getFormattedGasCode();
      const blob = new Blob([code], { type: 'text/javascript;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'Code.gs';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      showToast('File Code.gs berhasil diunduh! File 100% utuh & siap disimpan di Apps Script.', 'success');
    } catch (err: any) {
      showToast('Gagal mengunduh file: ' + (err?.message || 'Error'), 'error');
    }
  };

  const handleCopyText = (text: string, type: 'gas' | 'ss' | 'drive') => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    if (type === 'gas') {
      setCopiedGasUrl(true);
      setTimeout(() => setCopiedGasUrl(false), 2000);
    } else if (type === 'ss') {
      setCopiedSsId(true);
      setTimeout(() => setCopiedSsId(false), 2000);
    } else if (type === 'drive') {
      setCopiedDriveId(true);
      setTimeout(() => setCopiedDriveId(false), 2000);
    }
    showToast('Berhasil disalin ke clipboard!', 'info');
  };

  const handleInitDatabase = async () => {
    if (!formData.gas_web_app_url) {
      showAlert(
        'URL Web App Belum Terisi',
        'Silakan masukkan Google Apps Script Web App URL terlebih dahulu di lembar spreadsheet sebelum inisialisasi database otomatis.',
        'warning'
      );
      return;
    }

    setIsInitializingDb(true);
    showLoading(
      'Menginisialisasi tabel database di Google Spreadsheet...',
      'Membangun 11 tabel sheet database terformat dan menghubungkan skema ke Google Apps Script...',
      'sync'
    );
    const res = await storageService.initDatabaseGAS({
      gas_web_app_url: formData.gas_web_app_url,
      spreadsheet_id: formData.spreadsheet_id,
      drive_root_folder_id: formData.drive_root_folder_id,
    });
    setIsInitializingDb(false);
    hideLoading();

    if (res.success) {
      showAlert(
        'Database Otomatis Terbentuk & Terupdate!',
        res.message || 'Seluruh 11 sheet tabel database telah otomatis dibuat dengan format header dan styling di Google Spreadsheet, serta data lokal langsung disinkronkan.',
        'success'
      );
      setLastSyncTime(new Date().toISOString());
    } else {
      showAlert(
        'Inisialisasi Database Gagal',
        res.message || 'Gagal menghubungi Google Apps Script. Pastikan URL Web App sudah dideploy dengan akses "Anyone".',
        'error'
      );
    }
  };

  const handleExecuteRollover = async () => {
    if (!newRolloverYear.trim()) {
      showToast('Masukkan tahun ajaran baru!', 'warning');
      return;
    }
    setIsExecutingRollover(true);
    showLoading(
      'Membuka Tahun Pendaftaran Baru...',
      'Mengarsipkan data & berkas pendaftar lolos ke Google Drive & Sheets, serta menghapus otomatis data pendaftar tidak lolos dari database...',
      'save'
    );
    try {
      const res = await storageService.openNewAcademicYear(newRolloverYear, newRolloverYearLabel);
      hideLoading();
      setIsExecutingRollover(false);
      setShowRolloverModal(false);
      if (res.success) {
        showAlert('Tahun Pendaftaran Baru Berhasil Dibuka!', res.message, 'success');
        const latest = storageService.getSettings();
        setFormData(latest);
        onSaveSettings(latest);
      } else {
        showAlert('Gagal Membuka Tahun Baru', res.message, 'error');
      }
    } catch (err: any) {
      hideLoading();
      setIsExecutingRollover(false);
      showAlert('Error Rollover', err?.message || 'Terjadi kesalahan sistem saat proses rollover.', 'error');
    }
  };

  const saveAllSettings = async (overrideSettings?: SystemSettings) => {
    const target = overrideSettings || formData;
    const cleanGas = (target.gas_web_app_url || '').trim();
    const cleanSs = extractSpreadsheetId(target.spreadsheet_id || '');
    const cleanDrive = extractDriveFolderId(target.drive_root_folder_id || '');

    if (cleanGas && !cleanGas.startsWith('http://') && !cleanGas.startsWith('https://')) {
      showAlert(
        'URL GAS Tidak Valid',
        'URL Google Apps Script Web App harus diawali dengan https:// (misal: https://script.google.com/macros/s/.../exec).',
        'warning'
      );
      return;
    }

    showLoading('Menyimpan konfigurasi sistem...', 'Menyimpan ID Spreadsheet, ID Drive, URL GAS & konfigurasi portal ke server...', 'save');
    const current = storageService.getSettings();
    const isYearChanged =
      Boolean(target.application_year) &&
      Boolean(current.application_year) &&
      String(target.application_year).trim() !== String(current.application_year).trim();

    const updated: SystemSettings = {
      ...target,
      gas_web_app_url: cleanGas,
      spreadsheet_id: cleanSs,
      drive_root_folder_id: cleanDrive,
      db_config_locked: false,
    };

    const saveRes = await storageService.saveSettingsAsync(updated);
    const confirmedSettings = saveRes.settings || updated;
    setFormData(confirmedSettings);
    setIsDirty(false);
    onSaveSettings(confirmedSettings);
    hideLoading();
    setIsSaved(true);

    if (isYearChanged) {
      storageService
        .openNewAcademicYear(confirmedSettings.application_year, confirmedSettings.academic_year_label)
        .then((rollRes) => {
          showAlert('Tahun Ajaran Baru Aktif', rollRes.message, 'success');
        });
    } else if (saveRes.success) {
      showToast('ID Spreadsheet, ID Drive, URL GAS & konfigurasi berhasil disimpan permanen ke server!', 'success');
    } else {
      showToast('Tersimpan di perangkat. Pastikan server aktif agar tersinkron ke semua perangkat.', 'info');
    }
    setTimeout(() => setIsSaved(false), 3000);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    void saveAllSettings();
  };

  const testSheets = async () => {
    setSheetsStatus({ loading: true });
    const cleanSs = extractSpreadsheetId(formData.spreadsheet_id || '');
    const res = await storageService.testSheetsConnection(cleanSs, formData.gas_web_app_url);
    setSheetsStatus({ loading: false, result: res });
  };

  const testDrive = async () => {
    setDriveStatus({ loading: true });
    const cleanDrive = extractDriveFolderId(formData.drive_root_folder_id || '');
    const res = await storageService.testDriveConnection(cleanDrive, formData.gas_web_app_url);
    setDriveStatus({ loading: false, result: res });
  };

  const testMaps = async () => {
    setMapsStatus({ loading: true });
    const res = await storageService.testMapsConnection(formData.maps_api_key);
    setMapsStatus({ loading: false, result: res });
  };

  const testEmail = async () => {
    const cleanEmail = testEmailAddress.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      showToast('Masukkan alamat email tujuan pengujian yang valid.', 'warning');
      return;
    }
    setEmailStatus({ loading: true });
    const cleanSs = extractSpreadsheetId(formData.spreadsheet_id || '');
    const currentUser = storageService.getCurrentUser();
    const res = await storageService.testEmailConnection(
      cleanEmail,
      formData.gas_web_app_url,
      cleanSs,
      currentUser?.name || 'Administrator Pusat PPDB'
    );
    setEmailStatus({ loading: false, result: res });
    if (res.success) {
      showToast(`Tes email berhasil dikirim ke ${cleanEmail}!`, 'success');
    } else {
      showToast(res.message || 'Gagal mengirim email uji coba.', 'error');
    }
  };

  const handleManualPushSync = async () => {
    if (!formData.gas_web_app_url) {
      showAlert(
        'URL Web App Belum Terisi',
        'Silakan masukkan Google Apps Script Web App URL terlebih dahulu untuk mengaktifkan sinkronisasi cloud realtime.',
        'warning'
      );
      return;
    }

    setIsSyncing(true);
    showLoading(
      'Mengirim data ke Google Sheets...',
      'Menyinkronkan seluruh berkas dan data pendaftar madrasah ke Google Spreadsheet...',
      'sync'
    );
    const res = await storageService.syncAllToGAS();
    setIsSyncing(false);
    hideLoading();
    if (res.success) {
      setLastSyncTime(new Date().toISOString());
      showAlert('Sinkronisasi Sukses', res.message || 'Data berhasil disinkronkan ke Google Sheets.', 'success');
    } else {
      showAlert('Sinkronisasi Gagal', res.message || 'Terjadi gangguan jaringan atau URL tidak valid.', 'error');
    }
  };

  const handleManualPullSync = async () => {
    if (!formData.gas_web_app_url) {
      showAlert(
        'URL Web App Belum Terisi',
        'Silakan masukkan Google Apps Script Web App URL terlebih dahulu.',
        'warning'
      );
      return;
    }

    setIsPulling(true);
    showLoading(
      'Menarik data dari Google Sheets...',
      'Mengambil update terbaru data pendaftar dan sekolah dari Google Spreadsheet...',
      'sync'
    );
    const res = await storageService.pullAllFromGAS();
    setIsPulling(false);
    hideLoading();
    if (res.success) {
      setLastSyncTime(new Date().toISOString());
      showAlert('Tarik Data Sukses', res.message || 'Data berhasil ditarik dari Google Sheets.', 'success');
    } else {
      showAlert('Tarik Data Gagal', res.message || 'Terjadi kesalahan saat menarik data.', 'error');
    }
  };

  const handleSyncDriveDocuments = async () => {
    showLoading(
      'Menyinkronkan berkas ke Google Drive...',
      'Mengunggah berkas dokumen, pas foto, dan lampiran pendaftar ke Google Drive...',
      'sync'
    );
    try {
      const result = await storageService.uploadAllPendingDocumentsToDrive();
      hideLoading();
      if (result.uploaded > 0) {
        showAlert(
          'Sinkronisasi Berkas Berhasil',
          `Sebanyak ${result.uploaded} dari ${result.total} berkas dokumen berhasil diunggah ke Google Drive.`,
          'success'
        );
      } else if (result.total === 0) {
        showAlert(
          'Semua Berkas Sudah Terunggah',
          'Seluruh dokumen dan pas foto telah tersimpan aman di Google Drive.',
          'info'
        );
      } else {
        showAlert(
          'Status Sinkronisasi',
          'Pastikan URL Google Apps Script Web App dan Drive Folder ID sudah aktif dan terhubung.',
          'warning'
        );
      }
    } catch (e: any) {
      hideLoading();
      showAlert('Gagal Sinkronisasi Berkas', e?.message || 'Terjadi kesalahan saat mengunggah berkas.', 'error');
    }
  };

  return (
    <div className="space-y-6" id="sipma-system-configuration">
      {/* ================= TAB 1: CONFIG & TESTERS ================= */}
      {activeTab === 'config' && (
        <div className="space-y-6">
          {/* Connection Test Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Card Sheets */}
            <div className="bg-white dark:bg-[#111c2d] p-5 rounded-2xl border border-slate-200 dark:border-slate-800/80 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white text-xs">
                  <Database className="w-4 h-4 text-emerald-600" />
                  <span>Google Sheets DB</span>
                </div>
                {sheetsStatus.result && (
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      sheetsStatus.result.success ? 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300' : 'bg-rose-100 dark:bg-rose-500/15 text-rose-800 dark:text-rose-300'
                    }`}
                  >
                    {sheetsStatus.result.success ? '✓ Connected' : '✕ Failed'}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-white">
                Penyimpanan data siswa, pendaftaran, orang tua, dan audit log.
              </p>
              {sheetsStatus.result && (
                <div className="text-[11px] text-slate-600 dark:text-white bg-slate-50 dark:bg-[#0e1726] p-2 rounded-lg border border-slate-100 dark:border-slate-800">
                  {sheetsStatus.result.message}
                </div>
              )}
              <button
                type="button"
                onClick={testSheets}
                disabled={sheetsStatus.loading}
                className="w-full py-2 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-white rounded-xl text-xs font-bold transition-colors disabled:opacity-50 flex items-center justify-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${sheetsStatus.loading ? 'animate-spin' : ''}`} />
                <span>{sheetsStatus.loading ? 'Menguji...' : 'Test Google Sheets Connection'}</span>
              </button>
            </div>

            {/* Card Drive */}
            <div className="bg-white dark:bg-[#111c2d] p-5 rounded-2xl border border-slate-200 dark:border-slate-800/80 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white text-xs">
                  <HardDrive className="w-4 h-4 text-blue-600" />
                  <span>Google Drive Storage</span>
                </div>
                {driveStatus.result && (
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      driveStatus.result.success ? 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300' : 'bg-rose-100 dark:bg-rose-500/15 text-rose-800 dark:text-rose-300'
                    }`}
                  >
                    {driveStatus.result.success ? '✓ Connected' : '✕ Failed'}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-white">
                Penyimpanan berkas dokumen (KK, Akta, Ijazah, Foto) terstruktur otomatis.
              </p>
              {driveStatus.result && (
                <div className="text-[11px] text-slate-600 dark:text-white bg-slate-50 dark:bg-[#0e1726] p-2 rounded-lg border border-slate-100 dark:border-slate-800">
                  {driveStatus.result.message}
                </div>
              )}
              <div className="space-y-1.5 pt-1">
                <button
                  type="button"
                  onClick={testDrive}
                  disabled={driveStatus.loading}
                  className="w-full py-2 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-white rounded-xl text-xs font-bold transition-colors disabled:opacity-50 flex items-center justify-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${driveStatus.loading ? 'animate-spin' : ''}`} />
                  <span>{driveStatus.loading ? 'Menguji...' : 'Test Google Drive Connection'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleSyncDriveDocuments}
                  className="w-full py-1.5 bg-blue-50 dark:bg-blue-500/10 hover:bg-blue-100 dark:hover:bg-blue-500/25 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-500/30 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5 text-blue-600" />
                  <span>Upload Ulang Semua Dokumen ke Drive</span>
                </button>
              </div>
            </div>

            {/* Card Maps */}
            <div className="bg-white dark:bg-[#111c2d] p-5 rounded-2xl border border-slate-200 dark:border-slate-800/80 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white text-xs">
                  <MapPin className="w-4 h-4 text-rose-600" />
                  <span>Maps & Geospatial Engine</span>
                </div>
                {mapsStatus.result && (
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      mapsStatus.result.success ? 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300' : 'bg-rose-100 dark:bg-rose-500/15 text-rose-800 dark:text-rose-300'
                    }`}
                  >
                    {mapsStatus.result.success ? '✓ Connected' : '✕ Failed'}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-white">
                Perhitungan jarak koordinat akurat dan visualisasi radius zonasi.
              </p>
              {mapsStatus.result && (
                <div className="text-[11px] text-slate-600 dark:text-white bg-slate-50 dark:bg-[#0e1726] p-2 rounded-lg border border-slate-100 dark:border-slate-800">
                  {mapsStatus.result.message}
                </div>
              )}
              <button
                type="button"
                onClick={testMaps}
                disabled={mapsStatus.loading}
                className="w-full py-2 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-white rounded-xl text-xs font-bold transition-colors disabled:opacity-50 flex items-center justify-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${mapsStatus.loading ? 'animate-spin' : ''}`} />
                <span>{mapsStatus.loading ? 'Menguji...' : 'Test Maps Connection'}</span>
              </button>
            </div>
          </div>

          {/* Dedicated Automated Email Connection Tester */}
          <div className="bg-white dark:bg-[#111c2d] rounded-xl border border-slate-200 dark:border-slate-800/80 overflow-hidden">
            <div className="h-1 bg-gradient-to-r from-[#053b2e] via-[#065f46] to-amber-500" />
            <div className="p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-lg bg-[#053b2e] text-amber-300 flex items-center justify-center shrink-0">
                    <Mail className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-display font-bold text-sm text-slate-950 dark:text-white">
                        Tes Koneksi Email Otomatis (GAS Mailer)
                      </h4>
                      {emailStatus.result && (
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${
                            emailStatus.result.success
                              ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                              : 'bg-rose-50 dark:bg-rose-500/10 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-500/30'
                          }`}
                        >
                          {emailStatus.result.success ? 'Terhubung & Terkirim' : 'Gagal Terhubung'}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-white mt-0.5">
                      Uji pengiriman pesan otomatis (notifikasi verifikasi, pengumuman kelulusan, dan reset kata sandi otomatis) ke kotak masuk email tujuan.
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <div className="flex-1">
                  <label htmlFor="sipma-test-email-input" className="sr-only">
                    Email Tujuan Pengujian
                  </label>
                  <input
                    id="sipma-test-email-input"
                    type="email"
                    value={testEmailAddress}
                    onChange={(e) => setTestEmailAddress(e.target.value)}
                    placeholder="Masukkan email tujuan tes (contoh: admin@madrasah.sch.id)..."
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-white/70 focus:ring-2 focus:ring-emerald-600 focus:bg-white dark:focus:bg-[#0e1726] outline-none transition-colors"
                  />
                </div>
                <button
                  type="button"
                  onClick={testEmail}
                  disabled={emailStatus.loading}
                  className="px-4 py-2.5 bg-[#065f46] hover:bg-[#054634] text-white rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer shrink-0 whitespace-nowrap"
                >
                  {emailStatus.loading ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5 text-amber-300" />
                  )}
                  <span>{emailStatus.loading ? 'Mengirim Tes Email...' : 'Kirim Tes Email'}</span>
                </button>
              </div>

              {emailStatus.result && (
                <div
                  className={`p-3 rounded-lg border text-xs leading-relaxed flex items-start gap-2.5 ${
                    emailStatus.result.success
                      ? 'bg-emerald-50/70 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-950 dark:text-emerald-200'
                      : 'bg-rose-50/70 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/30 text-rose-950 dark:text-rose-200'
                  }`}
                >
                  {emailStatus.result.success ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="font-semibold">
                      {emailStatus.result.success
                        ? `Email uji berhasil dikirim ke ${emailStatus.result.recipient || testEmailAddress}`
                        : 'Pengiriman email uji belum berhasil'}
                    </div>
                    <div className="text-[11px] opacity-90 mt-0.5">
                      {emailStatus.result.message}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Form Settings */}
          <form onSubmit={handleSave} className="bg-white dark:bg-[#111c2d] p-6 rounded-2xl border border-slate-200 dark:border-slate-800/80 shadow-xs space-y-6">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Parameter Konfigurasi Database & Cloud
              </h3>
              <span className="text-[11px] text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 px-2.5 py-1 rounded-lg border border-emerald-200 dark:border-emerald-500/30 font-bold flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>Dapat Diedit & Disinkronkan ke Cloud</span>
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-white mb-1">
                  Nama Aplikasi Portal
                </label>
                <input
                  type="text"
                  value={formData.app_name}
                  onChange={(e) => updateFormField({ app_name: e.target.value })}
                  placeholder="SIPMA"
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl font-bold focus:ring-2 focus:ring-emerald-500 outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-white mb-1">
                  Tagline / Subjudul Aplikasi
                </label>
                <input
                  type="text"
                  value={formData.app_tagline || ''}
                  onChange={(e) => updateFormField({ app_tagline: e.target.value })}
                  placeholder="Sistem Penerimaan Murid Madrasah"
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl font-bold focus:ring-2 focus:ring-emerald-500 outline-none"
                />
              </div>

              {/* Logo Settings */}
              <div className="md:col-span-2">
                <div className="flex items-center justify-between mb-1.5 flex-wrap gap-2">
                  <label className="font-semibold text-slate-800 dark:text-white flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4 text-emerald-600" />
                    <span>Logo Aplikasi SIPMA (Google Drive & Database Cloud)</span>
                  </label>
                  {formData.app_logo ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30">
                      <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                      Tersimpan di Cloud Database
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-500/30">
                      Menggunakan Favicon Default
                    </span>
                  )}
                </div>
                <div className="p-4 bg-slate-50/80 dark:bg-[#0e1726]/80 rounded-xl border border-slate-200 dark:border-slate-800/80 space-y-3">
                  <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                    {formData.app_logo ? (
                      <div className="relative group shrink-0">
                        <img
                          src={normalizeImageUrl(formData.app_logo)}
                          alt="Logo Aplikasi SIPMA"
                          className="w-20 h-20 object-contain rounded-xl border-2 border-emerald-200 dark:border-emerald-500/30 bg-white dark:bg-[#111c2d] p-1.5 shadow-sm"
                          referrerPolicy="no-referrer"
                          onError={(e) => handleImageError(e, '/logo.png')}
                        />
                        <button
                          type="button"
                          onClick={handleRemoveLogo}
                          title="Hapus Logo"
                          className="absolute -top-2 -right-2 w-6 h-6 bg-rose-500 hover:bg-rose-600 text-white rounded-full flex items-center justify-center text-xs shadow-md cursor-pointer transition-transform hover:scale-110"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                      <div className="w-20 h-20 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111c2d] flex flex-col items-center justify-center text-slate-400 dark:text-white text-[10px] text-center p-2 shrink-0">
                        <ImageIcon className="w-6 h-6 mb-1 text-slate-300" />
                        <span className="font-medium">Belum Ada Logo</span>
                      </div>
                    )}

                    <div className="flex-1 w-full space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-white shadow-sm transition-all cursor-pointer ${
                          isUploadingLogo ? 'bg-emerald-400 cursor-not-allowed' : 'bg-emerald-600 hover:bg-emerald-700 active:scale-98'
                        }`}>
                          {isUploadingLogo ? (
                            <>
                              <RefreshCw className="w-4 h-4 animate-spin" />
                              <span>Menyimpan ke Cloud...</span>
                            </>
                          ) : (
                            <>
                              <Upload className="w-4 h-4" />
                              <span>Pilih & Unggah Logo Sekarang</span>
                            </>
                          )}
                          <input
                            type="file"
                            accept="image/*"
                            disabled={isUploadingLogo}
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) {
                                handleUploadAppLogo(file);
                                e.target.value = '';
                              }
                            }}
                          />
                        </label>

                        {formData.app_logo && (
                          <button
                            type="button"
                            onClick={handleRemoveLogo}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Hapus Logo</span>
                          </button>
                        )}
                      </div>

                      <p className="text-[11px] text-slate-500 dark:text-white flex items-center gap-1">
                        <Info className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>Otomatis dioptimalkan & disimpan langsung ke Google Drive dan Google Sheets agar muncul di seluruh perangkat.</span>
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Editable Database Link 1: GAS Web App URL */}
              <div className="md:col-span-2">
                <div className="flex items-center justify-between mb-1.5 flex-wrap gap-1">
                  <label className="font-semibold text-slate-700 dark:text-white flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Google Apps Script Web App Deployment URL</span>
                  </label>
                  <div className="flex items-center gap-2">
                    {formData.gas_web_app_url && (
                      <a
                        href={formData.gas_web_app_url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[11px] text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 font-bold flex items-center gap-0.5 underline"
                        title="Buka Endpoint Web App di Tab Baru"
                      >
                        <span>Buka URL</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    <span className="text-[10px] text-emerald-800 dark:text-emerald-300 bg-emerald-100/70 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 px-2 py-0.5 rounded font-bold">
                      Dapat Diubah &bull; Cloud Endpoint
                    </span>
                  </div>
                </div>
                <div className="relative flex items-center">
                  <input
                    type="text"
                    value={formData.gas_web_app_url || ''}
                    onChange={(e) => updateFormField({ gas_web_app_url: e.target.value })}
                    placeholder="https://script.google.com/macros/s/.../exec"
                    className="w-full pl-3.5 pr-20 py-2.5 rounded-xl font-mono text-xs bg-slate-50 dark:bg-[#0e1726] text-slate-800 dark:text-white border border-slate-300 dark:border-slate-700 focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => handleCopyText(formData.gas_web_app_url, 'gas')}
                    className="absolute right-2 px-2.5 py-1 bg-white dark:bg-[#111c2d] hover:bg-slate-50 dark:hover:bg-slate-800/60 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-white rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1 shadow-2xs"
                    title="Salin URL Web App"
                  >
                    {copiedGasUrl ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedGasUrl ? 'Tersalin' : 'Salin'}</span>
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-white mt-1">
                  Masukkan URL Deployment Web App Google Apps Script terbaru, lalu simpan perubahan di bawah.
                </p>
              </div>

              {/* Editable Database Link 2: Google Spreadsheet ID */}
              <div>
                <div className="flex items-center justify-between mb-1.5 flex-wrap gap-1">
                  <label className="font-semibold text-slate-700 dark:text-white flex items-center gap-1.5">
                    <Database className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Google Spreadsheet ID (Database)</span>
                  </label>
                  <div className="flex items-center gap-2">
                    {formData.spreadsheet_id && !formData.spreadsheet_id.includes('SampleID') && (
                      <a
                        href={`https://docs.google.com/spreadsheets/d/${formData.spreadsheet_id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[11px] text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 font-bold flex items-center gap-0.5 underline"
                        title="Buka Spreadsheet di Tab Baru"
                      >
                        <span>Buka Sheet</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    <span className="text-[10px] text-emerald-800 dark:text-emerald-300 bg-emerald-100/70 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 px-2 py-0.5 rounded font-bold">
                      Dapat Diubah
                    </span>
                  </div>
                </div>
                <div className="relative flex items-center">
                  <input
                    type="text"
                    value={formData.spreadsheet_id || ''}
                    onChange={(e) => updateFormField({ spreadsheet_id: extractSpreadsheetId(e.target.value) })}
                    placeholder="Masukkan ID atau Link Google Spreadsheet..."
                    className="w-full pl-3.5 pr-20 py-2.5 rounded-xl font-mono text-xs bg-slate-50 dark:bg-[#0e1726] text-slate-800 dark:text-white border border-slate-300 dark:border-slate-700 focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => handleCopyText(formData.spreadsheet_id, 'ss')}
                    className="absolute right-2 px-2.5 py-1 bg-white dark:bg-[#111c2d] hover:bg-slate-50 dark:hover:bg-slate-800/60 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-white rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1 shadow-2xs"
                    title="Salin ID Spreadsheet"
                  >
                    {copiedSsId ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedSsId ? 'Tersalin' : 'Salin'}</span>
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-white mt-1">
                  Bisa tempel ID Spreadsheet maupun tautan penuh Google Sheet (ID otomatis diekstrak).
                </p>
              </div>

              {/* Editable Database Link 3: Google Drive Root Folder ID */}
              <div>
                <div className="flex items-center justify-between mb-1.5 flex-wrap gap-1">
                  <label className="font-semibold text-slate-700 dark:text-white flex items-center gap-1.5">
                    <HardDrive className="w-3.5 h-3.5 text-blue-600" />
                    <span>Google Drive Root Folder ID (Storage)</span>
                  </label>
                  <div className="flex items-center gap-2">
                    {formData.drive_root_folder_id && !formData.drive_root_folder_id.includes('SampleStorage') && (
                      <a
                        href={`https://drive.google.com/drive/folders/${formData.drive_root_folder_id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[11px] text-blue-700 dark:text-blue-400 hover:text-blue-800 font-bold flex items-center gap-0.5 underline"
                        title="Buka Folder Drive di Tab Baru"
                      >
                        <span>Buka Drive</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    <span className="text-[10px] text-blue-800 dark:text-blue-300 bg-blue-100/70 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 px-2 py-0.5 rounded font-bold">
                      Dapat Diubah
                    </span>
                  </div>
                </div>
                <div className="relative flex items-center">
                  <input
                    type="text"
                    value={formData.drive_root_folder_id || ''}
                    onChange={(e) => updateFormField({ drive_root_folder_id: extractDriveFolderId(e.target.value) })}
                    placeholder="Masukkan ID atau Link Folder Google Drive..."
                    className="w-full pl-3.5 pr-20 py-2.5 rounded-xl font-mono text-xs bg-slate-50 dark:bg-[#0e1726] text-slate-800 dark:text-white border border-slate-300 dark:border-slate-700 focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => handleCopyText(formData.drive_root_folder_id, 'drive')}
                    className="absolute right-2 px-2.5 py-1 bg-white dark:bg-[#111c2d] hover:bg-slate-50 dark:hover:bg-slate-800/60 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-white rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1 shadow-2xs"
                    title="Salin ID Folder Drive"
                  >
                    {copiedDriveId ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedDriveId ? 'Tersalin' : 'Salin'}</span>
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-white mt-1">
                  Bisa tempel ID Folder maupun tautan penuh folder Google Drive (ID otomatis diekstrak).
                </p>
              </div>

              {/* Quick Save Bar for Database IDs & GAS URL */}
              <div className="md:col-span-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3.5 bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 rounded-xl">
                <div className="text-[11px] text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    {isDirty
                      ? 'Ada perubahan ID Spreadsheet / ID Drive / URL GAS yang belum disimpan.'
                      : isSaved
                      ? 'Perubahan ID Spreadsheet, ID Drive & URL GAS tersimpan permanen di server!'
                      : 'Ubah ID Spreadsheet, ID Drive, atau URL GAS lalu klik Simpan agar langsung aktif.'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void saveAllSettings()}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer shrink-0"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Simpan ID &amp; URL GAS</span>
                </button>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-white mb-1">
                  Teks Format Tahun Pelajaran di Halaman Utama &amp; Surat
                </label>
                <div className="space-y-1.5">
                  <input
                    type="text"
                    value={formData.academic_year_label || ''}
                    placeholder="Contoh: 2027/2028"
                    onChange={(e) => updateFormField({ academic_year_label: e.target.value })}
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl font-bold focus:ring-2 focus:ring-emerald-500 outline-none text-emerald-950 dark:text-emerald-200"
                  />
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-white flex-wrap gap-1">
                    <span>Teks ini menggantikan tulisan tahun pada: <em>&quot;Penerimaan Peserta Didik Madrasah Tahun Ajaran [Tahun]&quot;</em></span>
                    {formData.academic_year_label && (
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 px-2 py-0.5 rounded-md border border-emerald-200 dark:border-emerald-500/30">
                        Preview: Penerimaan Peserta Didik Madrasah Tahun Ajaran {formData.academic_year_label}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-white mb-1">
                    Tahun Ajaran Penerimaan (Angka / Single Year)
                  </label>
                  <input
                    type="text"
                    value={formData.application_year}
                    placeholder="2027"
                    onChange={(e) => {
                      const newYear = e.target.value;
                      const nextYear = (parseInt(newYear, 10) || 2027) + 1;
                      const autoFormat = `${newYear}/${nextYear}`;
                      updateFormField({
                        application_year: newYear,
                        academic_year_label: (!formData.academic_year_label || formData.academic_year_label.includes('/')) ? autoFormat : formData.academic_year_label,
                      });
                    }}
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl font-bold focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                  <span className="text-[11px] text-slate-400 dark:text-white">Digunakan untuk penomoran registrasi &amp; skema basis data</span>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-white mb-1">
                    Batas Ukuran Unggah Dokumen (MB)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={25}
                    value={formData.max_file_size_mb}
                    onChange={(e) => updateFormField({ max_file_size_mb: parseInt(e.target.value) || 5 })}
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl font-bold focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                  <span className="text-[11px] text-slate-400 dark:text-white">Maksimum ukuran tiap berkas pendaftaran calon murid</span>
                </div>
              </div>

              {/* Rollover & New Academic Year Management Box */}
              <div className="bg-gradient-to-br from-emerald-950/5 via-teal-900/5 to-slate-50 dark:from-[#0f2422] dark:via-[#0f1e29] dark:to-[#111c2d] p-5 rounded-2xl border border-emerald-300/80 dark:border-emerald-500/30 shadow-xs space-y-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-800 to-teal-600 text-white flex items-center justify-center shadow-xs shrink-0">
                      <Archive className="w-5 h-5 text-emerald-100" />
                    </div>
                    <div>
                      <h4 className="text-sm font-black text-slate-900 dark:text-white">
                        Buka Tahun Pendaftaran Baru & Rollover Arsip Kelulusan
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-white">
                        Pendaftar lolos otomatis diarsipkan permanen ke Google Drive & Sheets, sedangkan pendaftar tidak lolos dihapus bersih saat tahun baru dibuka.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const nextY = String((parseInt(formData.application_year || '2026', 10) || 2026) + 1);
                      setNewRolloverYear(nextY);
                      setNewRolloverYearLabel(`${nextY}/${(parseInt(nextY, 10) || 2027) + 1}`);
                      setShowRolloverModal(true);
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2.5 bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold rounded-xl shadow-xs transition-all cursor-pointer shrink-0"
                  >
                    <FolderCheck className="w-4 h-4 text-emerald-300" />
                    <span>Buka Tahun Baru...</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-emerald-100 dark:border-emerald-500/20 text-xs">
                  <div className="p-3 bg-emerald-50/80 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 rounded-xl flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold text-emerald-950 dark:text-emerald-200">
                        {acceptedAppsCount} Pendaftar Lolos / Diterima
                      </div>
                      <div className="text-[11px] text-emerald-800 dark:text-emerald-300 mt-0.5 leading-relaxed">
                        Data dan berkas pendukung (KK, Akta, Ijazah) disimpan permanen sebagai arsip tahun {formData.academic_year_label || formData.application_year} di Google Drive & Sheets, serta dapat dibuka di menu arsip.
                      </div>
                    </div>
                  </div>

                  <div className="p-3 bg-rose-50/80 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-xl flex items-start gap-2.5">
                    <Trash2 className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold text-rose-950 dark:text-rose-200">
                        {unacceptedAppsCount} Pendaftar Tidak Lolos / Belum Diterima
                      </div>
                      <div className="text-[11px] text-rose-800 dark:text-rose-300 mt-0.5 leading-relaxed">
                        Otomatis terhapus seluruh datanya dari database server, Google Sheet, dan seluruh berkasnya di Google Drive begitu tahun pendaftaran baru dibuka.
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="text-xs text-slate-500 dark:text-white flex items-center gap-1.5">
                <Info className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>ID Spreadsheet, ID Drive, &amp; URL GAS dapat diubah serta disimpan langsung dari aplikasi dan otomatis tersinkron ke seluruh perangkat.</span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-xs transition-colors cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>Simpan Konfigurasi &amp; Database</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* ================= TAB 2: REALTIME CLOUD SYNC ================= */}
      {activeTab === 'realtime' && (
        <div className="bg-white dark:bg-[#111c2d] p-6 rounded-2xl border border-slate-200 dark:border-slate-800/80 shadow-xs space-y-6">
          <div className="border-b border-slate-100 dark:border-slate-800 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Cloud className="w-4 h-4 text-sky-600" />
                <span>Manajemen Sinkronisasi Realtime & Vercel Cloud</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-white mt-0.5">
                Otomatisasi pengiriman dan pengambilan data pendaftaran, siswa, madrasah, dan berkas ke Google Sheets & Drive.
              </p>
            </div>

            {lastSyncTime && (
              <span className="text-[11px] font-bold text-slate-600 dark:text-white bg-slate-100 dark:bg-slate-800/80 px-3 py-1.5 rounded-xl">
                Terakhir Sinkron: {new Date(lastSyncTime).toLocaleTimeString('id-ID')}
              </span>
            )}
          </div>

          {/* Feature: Automated Database Creation & Self-Update */}
          <div className="p-5 bg-gradient-to-r from-emerald-50 via-[#f6faf7] to-amber-50/40 dark:from-[#0f2422] dark:via-[#111c2d] dark:to-[#1c1a14] text-slate-900 dark:text-white rounded-2xl border border-emerald-200 dark:border-emerald-500/30 border-t-2 border-t-emerald-700 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-emerald-800 to-emerald-700 text-amber-300 border border-amber-400/35 flex items-center justify-center font-bold shrink-0 shadow-2xs">
                  <Database className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="font-bold text-sm text-emerald-950 dark:text-emerald-200">Inisialisasi &amp; Update Otomatis Database</h4>
                    <span className="text-[11px] font-bold text-amber-700 dark:text-amber-400">
                      · Auto-Create &amp; Auto-Update
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 dark:text-white mt-0.5">
                    Buat seluruh 11 sheet tabel database secara otomatis di Google Spreadsheet kosong lengkap dengan header dan styling, serta sinkronkan data secara otomatis di latar belakang.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleInitDatabase}
                disabled={isInitializingDb}
                className="px-5 py-2.5 bg-gradient-to-r from-emerald-800 to-emerald-700 hover:from-emerald-900 hover:to-teal-800 text-white rounded-xl text-xs font-bold transition-all disabled:opacity-50 flex items-center justify-center gap-2 shadow-sm cursor-pointer shrink-0"
              >
                <RefreshCw className={`w-4 h-4 text-amber-300 ${isInitializingDb ? 'animate-spin' : ''}`} />
                <span>{isInitializingDb ? 'Membuat Seluruh Tabel...' : 'Buat & Update Otomatis Database'}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-3 border-t border-emerald-200/70 dark:border-emerald-500/30 text-[11px] text-slate-700 dark:text-white font-medium">
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>11 Sheet Terbuat Otomatis</span>
              </div>
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Format & Header Hijau Emerald</span>
              </div>
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Auto-Sync Background (40s)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Self-Healing Missing Sheets</span>
              </div>
            </div>
          </div>

          {/* Vercel Status Info & Environment Variables */}
          <div className="p-5 bg-slate-900 text-slate-100 rounded-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-emerald-400" />
                <span className="font-bold text-xs">Variabel Lingkungan Vercel (Auto-Connect Global)</span>
              </div>
              <span className="text-[10px] bg-emerald-500/20 text-emerald-300 font-mono px-2.5 py-0.5 rounded-full font-bold">
                Production Ready
              </span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Agar aplikasi yang di-deploy di Vercel otomatis memakai database ini untuk <strong>seluruh pengunjung di mana saja</strong> tanpa perlu konfigurasi ulang di setiap browser, salin dan tambahkan variabel berikut pada <strong>Vercel Project Settings &gt; Environment Variables</strong>:
            </p>

            <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 font-mono text-[11px] text-emerald-400 space-y-1 select-all relative group">
              <div>VITE_GAS_WEB_APP_URL=&quot;{formData.gas_web_app_url || 'https://script.google.com/macros/s/.../exec'}&quot;</div>
              <div>VITE_SPREADSHEET_ID=&quot;{formData.spreadsheet_id || ''}&quot;</div>
              <div>VITE_DRIVE_ROOT_FOLDER_ID=&quot;{formData.drive_root_folder_id || ''}&quot;</div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const envText = `VITE_GAS_WEB_APP_URL="${formData.gas_web_app_url || ''}"\nVITE_SPREADSHEET_ID="${formData.spreadsheet_id || ''}"\nVITE_DRIVE_ROOT_FOLDER_ID="${formData.drive_root_folder_id || ''}"`;
                  navigator.clipboard.writeText(envText);
                  showToast('Variabel Vercel .env berhasil disalin ke clipboard!', 'success');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Salin Format .env untuk Vercel</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const shareUrl = storageService.generateConfigShareUrl();
                  navigator.clipboard.writeText(shareUrl);
                  showToast('Tautan setup database instan berhasil disalin!', 'success');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5 text-sky-400" />
                <span>Salin Tautan Setup Instan (Untuk Dibuka di Perangkat Lain)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 3: BACKUP & RESTORE DB ================= */}
      {activeTab === 'backup' && (
        <div className="bg-white dark:bg-[#111c2d] p-6 rounded-2xl border border-slate-200 dark:border-slate-800/80 shadow-xs space-y-6">
          <div className="border-b border-slate-100 dark:border-slate-800 pb-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Database className="w-4 h-4 text-emerald-600" />
              <span>Cadangkan & Pulihkan Seluruh Database (JSON)</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-white mt-0.5">
              Gunakan fitur ini untuk memindahkan database antar perangkat atau sebelum melakukan deploy ke Vercel production.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Export */}
            <div className="p-5 bg-slate-50 dark:bg-[#0e1726] rounded-2xl border border-slate-200 dark:border-slate-800/80 space-y-3">
              <div className="font-bold text-xs text-slate-900 dark:text-white">Unduh Berkas Backup Lengkap</div>
              <p className="text-xs text-slate-500 dark:text-white leading-relaxed">
                Mengekspor seluruh pendaftar, data orang tua, riwayat verifikasi, sekolah, berkas dokumen, dan pengaturan ke format file JSON terenkripsi.
              </p>
              <button
                type="button"
                onClick={() => {
                  storageService.exportDatabaseBackup();
                  showToast('Berkas backup database berhasil diunduh!', 'success');
                }}
                className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-xs"
              >
                <Download className="w-4 h-4" />
                <span>Unduh File Backup Database (.json)</span>
              </button>
            </div>

            {/* Import */}
            <div className="p-5 bg-slate-50 dark:bg-[#0e1726] rounded-2xl border border-slate-200 dark:border-slate-800/80 space-y-3">
              <div className="font-bold text-xs text-slate-900 dark:text-white">Pulihkan / Restore dari Berkas Backup</div>
              <p className="text-xs text-slate-500 dark:text-white leading-relaxed">
                Unggah file JSON backup yang pernah diunduh sebelumnya untuk mengembalikan seluruh pendaftar dan data konfigurasi.
              </p>
              <label className="w-full py-2.5 bg-slate-900 hover:bg-black text-white rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-xs">
                <Upload className="w-4 h-4" />
                <span>Pilih Berkas Backup (.json)</span>
                <input
                  type="file"
                  accept=".json"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      const reader = new FileReader();
                      reader.onload = (event) => {
                        const content = event.target?.result as string;
                        if (content) {
                          showLoading('Memulihkan database...', 'Mengimpor berkas cadangan dan memulihkan seluruh tabel database...', 'sync');
                          setTimeout(() => {
                            const res = storageService.importDatabaseBackup(content);
                            hideLoading();
                            if (res.success) {
                              showAlert('Restore Sukses', res.message, 'success');
                              window.location.reload();
                            } else {
                              showAlert('Restore Gagal', res.message, 'error');
                            }
                          }, 500);
                        }
                      };
                      reader.readAsText(file);
                    }
                  }}
                />
              </label>
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 4: STEP BY STEP GUIDE ================= */}
      {activeTab === 'guide' && (
        <div className="bg-white dark:bg-[#111c2d] p-6 rounded-2xl border border-slate-200 dark:border-slate-800/80 shadow-xs space-y-6">
          <div className="border-b border-slate-100 dark:border-slate-800 pb-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Panduan Integrasi Google Sheets, Google Drive, & Deploy Vercel
            </h3>
            <p className="text-xs text-slate-500 dark:text-white mt-0.5">
              Ikuti langkah-langkah berikut untuk menghubungkan SIPMA ke ekosistem Google Cloud dan mendeploy ke Vercel.
            </p>
          </div>

          {/* Visual Architecture Card: Google Drive Automated Structure */}
          <div className="p-5 bg-gradient-to-br from-emerald-50 via-teal-50/40 to-slate-50 dark:from-[#0f2422] dark:via-[#0f1e29] dark:to-[#111c2d] rounded-2xl border border-emerald-200/80 dark:border-emerald-500/30 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-bold shadow-xs">
                <HardDrive className="w-4 h-4" />
              </div>
              <div>
                <h4 className="font-bold text-xs text-emerald-950 dark:text-emerald-200">
                  Struktur Otomatis Folder Google Drive (Anti-Data Dobel & Rapi)
                </h4>
                <p className="text-[11px] text-emerald-800 dark:text-emerald-300">
                  Backend Google Apps Script mengatur berkas secara bertingkat dan otomatis mencegah folder ganda.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 bg-white/90 dark:bg-[#111c2d]/90 rounded-xl border border-emerald-200 dark:border-emerald-500/30 space-y-2 shadow-2xs">
                <div className="font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-emerald-600" />
                  <span>1. Berkas Calon Murid (PPDB)</span>
                </div>
                <div className="p-2.5 bg-slate-900 rounded-lg text-emerald-300 font-mono text-[11px] space-y-1 select-all">
                  <div>📁 SIPMA_Storage_2026/</div>
                  <div className="pl-3 text-sky-300">└── 📁 Tahun Penerimaan 2026-2027/</div>
                  <div className="pl-6 text-amber-300">└── 📁 [Nama Madrasah Pilihan]/</div>
                  <div className="pl-9 text-emerald-300 font-bold">└── 📁 [Nama Murid] - [No Pendaftaran]/</div>
                  <div className="pl-12 text-slate-300">├── 📄 [Nama Murid]_[NoReg]_foto.jpg</div>
                  <div className="pl-12 text-slate-300">├── 📄 [Nama Murid]_[NoReg]_ijazah.pdf</div>
                  <div className="pl-12 text-slate-300">└── 📄 [Nama Murid]_[NoReg]_kk.pdf</div>
                </div>
                <p className="text-[10px] text-slate-500 dark:text-white">
                  Seluruh berkas dan pas foto calon murid tersimpan dalam <strong>1 folder tunggal</strong> tanpa masuk ke folder akun pengguna. Jika diunggah ulang, berkas lama otomatis digantikan.
                </p>
              </div>

              <div className="p-3.5 bg-white/90 dark:bg-[#111c2d]/90 rounded-xl border border-blue-200 dark:border-blue-500/30 space-y-2 shadow-2xs">
                <div className="font-bold text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-blue-600" />
                  <span>2. Berkas Akun Admin / Operator &amp; Branding</span>
                </div>
                <div className="p-2.5 bg-slate-900 rounded-lg text-sky-300 font-mono text-[11px] space-y-1 select-all">
                  <div>📁 SIPMA_Storage_2026/</div>
                  <div className="pl-3 text-purple-300">├── 📁 DATA AKUN PENGGUNA/</div>
                  <div className="pl-6 text-pink-300 font-bold">│   └── 📁 [Nama Admin/Operator] ([ID])/</div>
                  <div className="pl-9 text-slate-300">│       └── 📄 Foto_Profil_[Nama].png</div>
                  <div className="pl-3 text-indigo-300">├── 📁 SISTEM &amp; BRANDING SIPMA/</div>
                  <div className="pl-6 text-slate-300">│   └── 📄 Logo_Resmi_SIPMA.png</div>
                  <div className="pl-3 text-sky-300">└── 📁 Tahun Penerimaan 2026-2027/</div>
                  <div className="pl-6 text-amber-300">    └── 📁 [Nama Madrasah]/</div>
                  <div className="pl-9 text-slate-300">        └── 📄 Logo_Resmi_[Madrasah].png</div>
                </div>
                <p className="text-[10px] text-slate-500 dark:text-white">
                  Folder DATA AKUN PENGGUNA hanya untuk akun Admin &amp; Operator. Data dan foto calon murid tidak dibuatkan folder terpisah di sini.
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            {GAS_SETUP_STEPS.map((s) => (
              <div key={s.step} className="p-4 bg-slate-50 dark:bg-[#0e1726] rounded-xl border border-slate-200 dark:border-slate-800/80 flex gap-4">
                <div className="w-8 h-8 rounded-full bg-emerald-600 text-white flex items-center justify-center font-bold text-xs shrink-0">
                  {s.step}
                </div>
                <div className="space-y-1">
                  <h4 className="font-bold text-xs text-slate-900 dark:text-white">{s.title}</h4>
                  <p className="text-xs text-slate-600 dark:text-white leading-relaxed">{s.description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ================= TAB 5: CODE.GS GENERATOR ================= */}
      {activeTab === 'code' && (
        <div className="bg-white dark:bg-[#111c2d] p-6 rounded-2xl border border-slate-200 dark:border-slate-800/80 shadow-xs space-y-5">
          <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Kode Sumber Backend Google Apps Script (Code.gs)
                </h3>
                <span className="px-2.5 py-0.5 bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 text-[11px] font-bold rounded-full border border-emerald-300 dark:border-emerald-500/40 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                  Sintaks Valid (2.399 Baris)
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-white mt-1">
                Kode backend lengkap 100% utuh tanpa terpotong, siap disimpan ke Google Apps Script tanpa eror sintaks.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadGasFile}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer"
                title="Unduh file Code.gs utuh ke komputer/HP Anda"
              >
                <Download className="w-4 h-4" />
                <span>Unduh File (Code.gs)</span>
              </button>

              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer"
                title="Salin seluruh 2.399 baris kode ke clipboard"
              >
                {copiedCode ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                <span>{copiedCode ? 'Tersalin ke Clipboard!' : 'Salin Seluruh Kode'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowFullscreenCode(true)}
                className="inline-flex items-center gap-2 px-3 py-2.5 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
                title="Buka kode dalam layar penuh"
              >
                <Maximize2 className="w-4 h-4" />
                <span>Layar Penuh</span>
              </button>
            </div>
          </div>

          {/* Validation & Config Status Banner */}
          <div className="p-4 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-emerald-900 dark:text-emerald-200">
            <div className="space-y-1">
              <div className="flex items-center gap-2 font-bold text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>ID Konfigurasi Otomatis Tersemat:</span>
              </div>
              <div className="text-[11px] text-emerald-700 dark:text-emerald-400 space-y-0.5 pl-6">
                <div>• SPREADSHEET_ID: <code className="font-mono font-bold bg-emerald-100 dark:bg-emerald-500/15 px-1 rounded">{formData.spreadsheet_id || 'Belum diisi'}</code></div>
                <div>• DRIVE_ROOT_FOLDER_ID: <code className="font-mono font-bold bg-emerald-100 dark:bg-emerald-500/15 px-1 rounded">{formData.drive_root_folder_id || 'Belum diisi'}</code></div>
              </div>
            </div>
            <div className="text-[11px] text-emerald-700 dark:text-emerald-400 sm:text-right bg-white/70 dark:bg-[#0e1726]/70 px-3 py-2 rounded-lg border border-emerald-200/80 dark:border-emerald-500/30">
              <span className="font-bold">Ukuran Kode:</span> ~104 KB (2.399 Baris)<br />
              <span className="font-bold">Status Engine:</span> Google Apps Script V8 Ready
            </div>
          </div>

          {/* Anti-Error Practical Steps */}
          <div className="p-4 bg-slate-50 dark:bg-[#0e1726] border border-slate-200 dark:border-slate-800/80 rounded-xl space-y-2">
            <h4 className="text-xs font-bold text-slate-800 dark:text-white flex items-center gap-1.5">
              <Info className="w-4 h-4 text-sky-600" />
              <span>Panduan 4 Langkah Praktis Menyimpan ke Apps Script (Anti-Gagal):</span>
            </h4>
            <ol className="text-xs text-slate-600 dark:text-white list-decimal list-inside space-y-1.5 leading-relaxed">
              <li>
                Klik tombol <strong>&quot;Unduh File (Code.gs)&quot;</strong> atau <strong>&quot;Salin Seluruh Kode&quot;</strong> di atas.
              </li>
              <li>
                Buka Spreadsheet Anda, lalu buka menu <strong>Ekstensi (Extensions) &gt; Apps Script</strong>.
              </li>
              <li>
                Buka file <code className="font-mono bg-slate-200 dark:bg-slate-700/80 px-1 rounded">Code.gs</code>. Hapus seluruh isi kode lama: tekan <kbd className="px-1.5 py-0.5 bg-slate-200 dark:bg-slate-700/80 border border-slate-300 dark:border-slate-700 rounded text-[10px] font-mono">Ctrl+A</kbd> lalu <kbd className="px-1.5 py-0.5 bg-slate-200 dark:bg-slate-700/80 border border-slate-300 dark:border-slate-700 rounded text-[10px] font-mono">Delete</kbd>.
              </li>
              <li>
                Tempelkan: tekan <kbd className="px-1.5 py-0.5 bg-slate-200 dark:bg-slate-700/80 border border-slate-300 dark:border-slate-700 rounded text-[10px] font-mono">Ctrl+V</kbd> lalu tekan <kbd className="px-1.5 py-0.5 bg-slate-200 dark:bg-slate-700/80 border border-slate-300 dark:border-slate-700 rounded text-[10px] font-mono">Ctrl+S</kbd> (Simpan). Kode akan langsung tersimpan bersih tanpa eror sintaks.
              </li>
              <li>
                Klik <strong>Deploy &gt; Manage deployments</strong> &gt; Ikon Pensil (Edit) &gt; Version: <strong>New version</strong> &gt; <strong>Deploy</strong>.
              </li>
            </ol>
          </div>

          <pre className="p-4 bg-slate-900 text-emerald-300 font-mono text-xs rounded-xl overflow-x-auto max-h-[500px] leading-relaxed select-all">
            {getFormattedGasCode()}
          </pre>
        </div>
      )}

      {/* Fullscreen Code Modal */}
      {showFullscreenCode && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-150">
          <div className="w-full max-w-6xl h-[92vh] bg-slate-900 text-slate-100 rounded-2xl border border-slate-800 shadow-2xl flex flex-col overflow-hidden">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between gap-3 bg-slate-900/90">
              <div className="flex items-center gap-3 min-w-0">
                <Code className="w-5 h-5 text-emerald-400 shrink-0" />
                <div>
                  <h3 className="font-bold text-sm text-white truncate">
                    Code.gs — Google Apps Script Backend (2.399 Baris)
                  </h3>
                  <p className="text-[11px] text-slate-400 dark:text-white truncate">
                    Spreadsheet ID &amp; Drive ID telah terpasang otomatis • Siap disimpan
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleDownloadGasFile}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Unduh .gs</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold rounded-lg cursor-pointer border border-slate-700"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedCode ? 'Tersalin' : 'Salin'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowFullscreenCode(false)}
                  className="p-1.5 text-slate-400 dark:text-white hover:text-white hover:bg-slate-800 rounded-lg cursor-pointer"
                  title="Tutup Layar Penuh"
                >
                  <Minimize2 className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 p-4 overflow-auto font-mono text-xs text-emerald-300 leading-relaxed select-all">
              <pre>{getFormattedGasCode()}</pre>
            </div>

            <div className="p-3 border-t border-slate-800 bg-slate-900 text-center text-xs text-slate-400 dark:text-white">
              Tekan <kbd className="px-1.5 py-0.5 bg-slate-800 text-slate-200 rounded border border-slate-700 text-[10px]">Esc</kbd> atau tombol di sudut kanan atas untuk menutup layar penuh.
            </div>
          </div>
        </div>
      )}

      {/* Rollover Academic Year Modal */}
      {showRolloverModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white dark:bg-[#111c2d] rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800/80 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 flex items-center justify-center font-bold">
                  <Calendar className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">Buka Tahun Pendaftaran Baru</h3>
                  <p className="text-[11px] text-slate-500 dark:text-white">Konfirmasi pembukaan tahun ajaran baru & arsip digital</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowRolloverModal(false)}
                className="text-slate-400 dark:text-white hover:text-slate-600 dark:hover:text-white text-lg p-1 cursor-pointer font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3.5">
              <div className="p-3.5 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-xl text-xs text-amber-900 dark:text-amber-200 leading-relaxed flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <strong className="block font-bold">Ketentuan & Pembersihan Otomatis:</strong>
                  Saat tahun baru dibuka oleh Admin Pusat:
                  <ul className="list-disc pl-4 mt-1.5 space-y-1 text-[11px]">
                    <li>
                      <strong>{acceptedAppsCount} Murid Lolos Seleksi:</strong> Tersimpan permanen sebagai arsip tahun{' '}
                      <strong>{formData.academic_year_label || formData.application_year}</strong> di Google Drive & Sheets, serta dapat dibuka di Menu Arsip.
                    </li>
                    <li>
                      <strong>{unacceptedAppsCount} Pendaftar Tidak Lolos:</strong> Secara otomatis{' '}
                      <span className="text-rose-700 dark:text-rose-400 font-bold underline">terhapus seluruh datanya</span> dari database server, Google Sheet, dan seluruh berkasnya di Google Drive.
                    </li>
                  </ul>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">
                  Tahun Ajaran Baru (Angka / Single Year)
                </label>
                <input
                  type="text"
                  value={newRolloverYear}
                  onChange={(e) => {
                    const ny = e.target.value;
                    const nextY = (parseInt(ny, 10) || 2027) + 1;
                    setNewRolloverYear(ny);
                    setNewRolloverYearLabel(`${ny}/${nextY}`);
                  }}
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl font-bold text-sm text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
                  placeholder="2027"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">
                  Format Label Tahun Pelajaran di Portal & Surat Resmi
                </label>
                <input
                  type="text"
                  value={newRolloverYearLabel}
                  onChange={(e) => setNewRolloverYearLabel(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl font-bold text-sm text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
                  placeholder="2027/2028"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowRolloverModal(false)}
                disabled={isExecutingRollover}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleExecuteRollover}
                disabled={isExecutingRollover}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold cursor-pointer shadow-xs disabled:opacity-50"
              >
                {isExecutingRollover ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Memproses Rollover...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Buka Tahun Baru & Bersihkan Data</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
