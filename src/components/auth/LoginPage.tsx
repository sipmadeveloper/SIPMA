import React, { useState } from 'react';
import {
  LogIn,
  Mail,
  ShieldCheck,
  GraduationCap,
  ArrowRight,
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  KeyRound,
  X,
  CheckCircle2,
} from 'lucide-react';
import { UserRole, SystemSettings } from '../../types/sipma';
import { normalizeImageUrl, handleImageError } from '../../utils/imageUrl';
import { storageService } from '../../services/storageService';
import { useFeedback } from '../../context/FeedbackContext';
import { MadrasahGeometricOrnament } from '../common/MadrasahAccent';

interface Props {
  settings?: SystemSettings | null;
  onLogin: (email: string, role: UserRole) => void;
  onNavigateToRegister: () => void;
  onNavigateToHome: () => void;
}

export const LoginPage: React.FC<Props> = ({
  settings,
  onLogin,
  onNavigateToRegister,
  onNavigateToHome,
}) => {
  const { showAlert, showLoading, hideLoading } = useFeedback();
  const [selectedTab, setSelectedTab] = useState<'calon_murid' | 'admin'>('calon_murid');
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showForgotModal, setShowForgotModal] = useState<boolean>(false);
  const [forgotTab, setForgotTab] = useState<'calon_murid' | 'admin'>('calon_murid');
  const [forgotEmail, setForgotEmail] = useState<string>('');
  const [forgotNik, setForgotNik] = useState<string>('');
  const [forgotStep, setForgotStep] = useState<'verify' | 'success'>('verify');
  const [resetResult, setResetResult] = useState<{
    maskedEmail?: string;
    accountName?: string;
    spreadsheetSaved?: boolean;
    emailSent?: boolean;
    message?: string;
  } | null>(null);

  // App branding (strip any "Sistem Penerimaan Murid Madrasah" suffix/tagline as requested)
  const appName = (settings?.app_name || 'SIPMA')
    .replace(/\s*[-–—|:]\s*sistem\s+penerimaan\s+murid\s+madrasah\b/gi, '')
    .replace(/\s*sistem\s+penerimaan\s+murid\s+madrasah\b/gi, '')
    .trim() || 'SIPMA';
  const appLogo = settings?.app_logo;

  const handleTabChange = (tab: 'calon_murid' | 'admin') => {
    setSelectedTab(tab);
    setErrorMessage(null);
  };

  const handleOpenForgot = () => {
    setForgotTab(selectedTab);
    setForgotEmail(email.trim());
    setForgotNik('');
    setForgotStep('verify');
    setResetResult(null);
    setShowForgotModal(true);
  };

  const handleRequestAutomaticReset = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanIdent = forgotEmail.trim();
    const cleanNik = forgotNik.replace(/\D/g, '').trim();

    if (!cleanIdent) {
      showAlert(
        'Data Belum Lengkap',
        forgotTab === 'calon_murid'
          ? 'Silakan masukkan Email atau Nomor Registrasi yang terdaftar.'
          : 'Silakan masukkan Email resmi akun Admin / Operator yang terdaftar.',
        'warning'
      );
      return;
    }

    if (forgotTab === 'calon_murid' && cleanNik.length < 12) {
      showAlert(
        'NIK Siswa Diperlukan',
        'Untuk keamanan akun Calon Murid, harap masukkan 16 digit NIK siswa yang terdaftar.',
        'warning'
      );
      return;
    }

    showLoading('Membuat kata sandi baru, menyimpan ke Spreadsheet & mengirim email...');
    try {
      const res = await storageService.requestAutomaticPasswordReset({
        identifier: cleanIdent,
        nik: cleanNik,
        tab: forgotTab,
      });
      hideLoading();

      if (!res.success) {
        showAlert('Gagal Reset Kata Sandi', res.message, 'error');
        return;
      }

      if (cleanIdent.includes('@')) {
        setEmail(cleanIdent);
      }
      setPassword('');
      setResetResult({
        maskedEmail: res.masked_email,
        accountName: res.account_name,
        spreadsheetSaved: res.spreadsheet_saved,
        emailSent: res.email_sent,
        message: res.message,
      });
      setForgotStep('success');
    } catch (err: any) {
      hideLoading();
      showAlert('Gagal Reset Kata Sandi', err?.message || 'Terjadi kesalahan saat memproses permintaan.', 'error');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      setErrorMessage('Silakan masukkan alamat email yang terdaftar.');
      return;
    }
    if (!password) {
      setErrorMessage('Silakan masukkan kata sandi Anda.');
      return;
    }

    showLoading('Memverifikasi akun dan kata sandi...');

    try {
      let authRes = storageService.authenticateUser(cleanEmail, password, selectedTab);

      // If local state failed (e.g. password was just reset via email or another device), sync once from server DB
      if (!authRes.success && (authRes.code === 'INVALID_PASSWORD' || authRes.code === 'USER_NOT_FOUND')) {
        await storageService.syncWithServer(false).catch(() => {});
        authRes = storageService.authenticateUser(cleanEmail, password, selectedTab);
      }

      hideLoading();

      if (!authRes.success) {
        setErrorMessage(authRes.message);
        showAlert(
          authRes.code === 'INVALID_PASSWORD' ? 'Kata Sandi Salah' : 'Gagal Masuk',
          authRes.message,
          'error'
        );
        return;
      }

      const authenticatedUser = authRes.user!;
      onLogin(authenticatedUser.email, authenticatedUser.role);
    } catch {
      hideLoading();
      setErrorMessage('Terjadi kesalahan saat memverifikasi akun.');
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6F5] dark:bg-[#0b1220] flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8" id="sipma-login-page">
      <div className="w-full max-w-md mx-auto">
        <div className="bg-white dark:bg-[#111c2d] shadow-sm rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="h-1.5 bg-gradient-to-r from-[#053b2e] via-[#065f46] to-amber-500" />
          <div className="py-7 px-5 sm:px-8 space-y-5">
          <div className="text-center space-y-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onNavigateToHome}
              className="inline-flex flex-col items-center justify-center gap-2.5 group cursor-pointer"
              title={`Kembali ke Beranda ${appName}`}
            >
              {appLogo ? (
                <img
                  src={normalizeImageUrl(appLogo)}
                  alt={appName}
                  className="w-14 h-14 object-contain rounded-lg border border-slate-200 dark:border-slate-700 bg-white p-1 shrink-0 group-hover:border-emerald-700 transition-colors"
                  referrerPolicy="no-referrer"
                  onError={(e) => handleImageError(e)}
                />
              ) : (
                <div className="w-14 h-14 rounded-lg bg-[#053b2e] text-white flex items-center justify-center font-display font-bold text-2xl shrink-0">
                  {appName.charAt(0) || 'S'}
                </div>
              )}
              <span className="font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-white group-hover:text-[#065f46] dark:group-hover:text-emerald-400 transition-colors">
                {appName}
              </span>
            </button>

            <div>
              <h2 className="font-display text-base sm:text-lg font-bold text-emerald-950 dark:text-white">
                Masuk ke Portal PPDB Madrasah
              </h2>
              <p className="text-xs font-medium text-slate-600 dark:text-white mt-0.5">
                Gunakan email terdaftar untuk mengakses akun Anda.
              </p>
            </div>
          </div>
          {errorMessage && (
            <div className="p-3 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/40 text-rose-800 dark:text-white rounded-xl text-xs flex items-start gap-2 animate-in fade-in">
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            {/* Segmented Role Control */}
            <div>
              <label className="block font-semibold text-slate-800 dark:text-white mb-1.5">Masuk Sebagai</label>
              <div className="grid grid-cols-2 p-1 bg-slate-100 dark:bg-[#0e1726] border border-slate-200 dark:border-slate-700 rounded-lg gap-1">
                <button
                  type="button"
                  onClick={() => handleTabChange('calon_murid')}
                  className={`py-2 px-3 rounded-md font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                    selectedTab === 'calon_murid'
                      ? 'bg-[#065f46] text-white'
                      : 'text-slate-700 dark:text-white hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  <GraduationCap className={`w-4 h-4 shrink-0 ${selectedTab === 'calon_murid' ? 'text-amber-300' : 'text-slate-600 dark:text-white'}`} />
                  <span className="truncate">Calon Murid</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleTabChange('admin')}
                  className={`py-2 px-3 rounded-md font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                    selectedTab === 'admin'
                      ? 'bg-[#065f46] text-white'
                      : 'text-slate-700 dark:text-white hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  <ShieldCheck className={`w-4 h-4 shrink-0 ${selectedTab === 'admin' ? 'text-amber-300' : 'text-slate-600 dark:text-white'}`} />
                  <span className="truncate">Admin & Operator</span>
                </button>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-800 dark:text-white mb-1.5">
                {selectedTab === 'calon_murid' ? 'Email Calon Murid Terdaftar' : 'Email Admin / Operator Madrasah'}
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-500 dark:text-white absolute left-3 top-3 pointer-events-none" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={
                    selectedTab === 'calon_murid'
                      ? 'nama@email.com'
                      : 'admin@madrasah.sch.id'
                  }
                  className="w-full pl-9 pr-3 py-2.5 bg-white dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-white/70 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-600/20 outline-none font-medium text-xs transition-all"
                  required
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block font-semibold text-slate-800 dark:text-white">Kata Sandi</label>
                <button
                  type="button"
                  onClick={handleOpenForgot}
                  className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-400 hover:text-emerald-950 dark:hover:text-emerald-300 hover:underline cursor-pointer"
                >
                  Lupa Kata Sandi?
                </button>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 dark:text-white absolute left-3 top-3 pointer-events-none" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan kata sandi..."
                  className="w-full pl-9 pr-10 py-2.5 bg-white dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-white/70 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-600/20 outline-none font-medium text-xs transition-all"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-2.5 top-2.5 p-1 text-slate-500 dark:text-white hover:text-slate-800 dark:hover:text-white rounded-lg cursor-pointer transition-colors"
                  title={showPassword ? 'Sembunyikan Kata Sandi' : 'Tampilkan Kata Sandi'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-3 bg-[#065f46] hover:bg-[#054634] text-white rounded-lg font-semibold text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer mt-2"
            >
              <LogIn className="w-4 h-4" />
              <span>Masuk ke Portal</span>
            </button>
          </form>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 text-center space-y-2">
            <div className="text-xs font-medium text-slate-600 dark:text-white">
              Belum memiliki akun calon murid?
            </div>
            <button
              type="button"
              onClick={onNavigateToRegister}
              className="inline-flex items-center justify-center gap-1 text-xs font-bold text-[#065f46] dark:text-emerald-400 hover:underline cursor-pointer"
            >
              <span>Daftar Akun Calon Peserta Didik Baru</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          </div>
        </div>
      </div>

      {/* Modal Lupa / Reset Kata Sandi */}
      {showForgotModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white dark:bg-[#111c2d] w-full max-w-md rounded-xl shadow-xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[90vh]">
            <div className="relative overflow-hidden bg-[#053b2e] px-5 py-4 text-white flex items-center justify-between">
              <MadrasahGeometricOrnament
                className="absolute -right-8 -top-8 w-32 h-32 opacity-30"
                position="right"
              />
              <div className="relative flex items-center gap-2.5">
                <KeyRound className="w-5 h-5 text-amber-300" />
                <div>
                  <h3 className="font-display font-bold text-sm leading-tight">Reset Kata Sandi Akun</h3>
                  <p className="text-[11px] text-emerald-100">Pemulihan akses portal PPDB Madrasah</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowForgotModal(false)}
                className="relative p-1 rounded-lg text-emerald-100 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              {forgotStep === 'verify' && (
                <form onSubmit={handleRequestAutomaticReset} className="space-y-4">
                  {/* Account type switcher */}
                  <div className="grid grid-cols-2 p-1 bg-emerald-50 dark:bg-[#0e1726] border border-emerald-900/15 dark:border-slate-700 rounded-xl gap-1">
                    <button
                      type="button"
                      onClick={() => setForgotTab('calon_murid')}
                      className={`py-1.5 px-2.5 rounded-lg font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                        forgotTab === 'calon_murid'
                          ? 'bg-white dark:bg-[#162338] text-emerald-950 dark:text-white shadow-xs ring-1 ring-emerald-900/10 dark:ring-emerald-500/30'
                          : 'text-emerald-950/80 dark:text-white hover:text-emerald-950 dark:hover:text-white'
                      }`}
                    >
                      <GraduationCap className={`w-3.5 h-3.5 ${forgotTab === 'calon_murid' ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-600 dark:text-white'}`} />
                      <span>Calon Murid</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setForgotTab('admin')}
                      className={`py-1.5 px-2.5 rounded-lg font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                        forgotTab === 'admin'
                          ? 'bg-white dark:bg-[#162338] text-emerald-950 dark:text-white shadow-xs ring-1 ring-emerald-900/10 dark:ring-emerald-500/30'
                          : 'text-emerald-950/80 dark:text-white hover:text-emerald-950 dark:hover:text-white'
                      }`}
                    >
                      <ShieldCheck className={`w-3.5 h-3.5 ${forgotTab === 'admin' ? 'text-blue-700 dark:text-blue-400' : 'text-slate-600 dark:text-white'}`} />
                      <span>Admin & Operator</span>
                    </button>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-800 dark:text-white mb-1">
                      {forgotTab === 'calon_murid' ? 'Email / No. Registrasi' : 'Email Akun Terdaftar'}
                    </label>
                    <input
                      type="text"
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      placeholder={forgotTab === 'calon_murid' ? 'contoh: siswa@gmail.com atau REG-...' : 'contoh: admin@madrasah.sch.id'}
                      className="w-full px-3 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-white/70 focus:ring-2 focus:ring-emerald-600 focus:bg-white dark:focus:bg-[#0e1726] outline-none font-medium"
                      required
                    />
                  </div>

                  {forgotTab === 'calon_murid' && (
                    <div>
                      <label className="block font-semibold text-slate-800 dark:text-white mb-1">NIK Siswa (16 Digit)</label>
                      <input
                        type="text"
                        value={forgotNik}
                        onChange={(e) => setForgotNik(e.target.value)}
                        placeholder="Masukkan 16 digit NIK sesuai KK/KTP..."
                        maxLength={16}
                        className="w-full px-3 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-white/70 focus:ring-2 focus:ring-emerald-600 focus:bg-white dark:focus:bg-[#0e1726] outline-none font-medium"
                        required
                      />
                    </div>
                  )}

                  <div className="pt-2 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowForgotModal(false)}
                      className="px-4 py-2 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-white font-semibold rounded-xl cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-xl shadow-xs cursor-pointer flex items-center gap-1.5"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>Reset & Kirim ke Email</span>
                    </button>
                  </div>
                </form>
              )}

              {forgotStep === 'success' && (
                <div className="py-3 space-y-4">
                  <div className="text-center space-y-2">
                    <div className="w-12 h-12 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 flex items-center justify-center mx-auto">
                      <CheckCircle2 className="w-7 h-7" />
                    </div>
                    <h4 className="font-bold text-base text-slate-900 dark:text-white">Kata Sandi Baru Dibuat & Dikirim</h4>
                    <p className="text-slate-700 dark:text-white text-xs leading-relaxed">
                      {resetResult?.message || 'Kata sandi baru otomatis telah dibuat oleh sistem dan dikirimkan ke email akun Anda.'}
                    </p>
                  </div>

                  <div className="p-3.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl space-y-2 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-600 dark:text-white font-medium">Pemilik Akun:</span>
                      <span className="font-bold text-slate-900 dark:text-white">{resetResult?.accountName || forgotEmail}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-600 dark:text-white font-medium">Email Tujuan:</span>
                      <span className="font-mono font-bold text-blue-800 dark:text-blue-300">{resetResult?.maskedEmail || '-'}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-600 dark:text-white font-medium">Database & Spreadsheet:</span>
                      <span className="font-semibold text-emerald-800 dark:text-emerald-300">
                        {resetResult?.spreadsheetSaved ? 'Tersimpan Permanen' : 'Tersimpan di Server (Sinkronisasi Aktif)'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-600 dark:text-white font-medium">Status Email GAS:</span>
                      <span className={`font-semibold ${resetResult?.emailSent ? 'text-emerald-800 dark:text-emerald-300' : 'text-amber-800 dark:text-amber-300'}`}>
                        {resetResult?.emailSent ? 'Terkirim ke Kotak Masuk' : 'Sedang Diproses / Cek Pengaturan GAS'}
                      </span>
                    </div>
                  </div>

                  <div className="p-3 bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/40 rounded-xl text-[11px] text-emerald-900 dark:text-white leading-relaxed">
                    Silakan buka kotak masuk email Anda (<strong>{resetResult?.maskedEmail}</strong>) untuk melihat kata sandi baru yang dikirimkan oleh sistem, lalu masukkan kata sandi tersebut pada form login.
                  </div>

                  <div>
                    <button
                      type="button"
                      onClick={() => setShowForgotModal(false)}
                      className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl cursor-pointer"
                    >
                      Kembali & Masuk ke Portal
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
