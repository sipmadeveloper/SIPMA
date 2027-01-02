import React, { useState } from 'react';
import { User, Mail, Phone, Lock, CreditCard, ArrowRight, ArrowLeft, Eye, EyeOff } from 'lucide-react';
import { storageService } from '../../services/storageService';
import {
  normalizeIndonesianPhone,
  formatPhoneOnChange,
  isValidIndonesianPhone,
  PHONE_MIN_DIGITS,
  PHONE_MAX_DIGITS,
} from '../../utils/phone';
import { SystemSettings } from '../../types/sipma';
import { normalizeImageUrl } from '../../utils/imageUrl';
import { useFeedback } from '../../context/FeedbackContext';

interface Props {
  settings?: SystemSettings | null;
  onRegisterSuccess: (email: string, regNumber: string) => void;
  onNavigateToLogin: () => void;
  onNavigateToHome: () => void;
}

export const RegisterPage: React.FC<Props> = ({
  settings,
  onRegisterSuccess,
  onNavigateToLogin,
  onNavigateToHome,
}) => {
  const { showAlert } = useFeedback();
  const [name, setName] = useState<string>('');
  const [nik, setNik] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [phone, setPhone] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [gender, setGender] = useState<'L' | 'P'>('L');

  // App branding (strip any "Sistem Penerimaan Murid Madrasah" suffix/tagline as requested)
  const appName = (settings?.app_name || 'SIPMA')
    .replace(/\s*[-–—|:]\s*sistem\s+penerimaan\s+murid\s+madrasah\b/gi, '')
    .replace(/\s*sistem\s+penerimaan\s+murid\s+madrasah\b/gi, '')
    .trim() || 'SIPMA';
  const appLogo = settings?.app_logo;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !nik || !email || !password) {
      showAlert('Peringatan Pendaftaran', 'Harap lengkapi seluruh formulir data akun yang berbintang merah (*)', 'warning');
      return;
    }

    if (password.trim().length < 6) {
      showAlert('Peringatan Kata Sandi', 'Kata sandi akun pendaftaran minimal harus 6 karakter.', 'warning');
      return;
    }

    const normalizedPhone = normalizeIndonesianPhone(phone);
    if (normalizedPhone && !isValidIndonesianPhone(normalizedPhone)) {
      showAlert(
        'Nomor Telepon Tidak Valid',
        `Nomor WhatsApp / HP harus berupa ${PHONE_MIN_DIGITS}–${PHONE_MAX_DIGITS} digit angka yang valid (contoh: 081234567890).`,
        'warning'
      );
      return;
    }

    try {
      const { registration_number } = storageService.registerStudentUser({
        name,
        nik,
        email,
        phone: normalizedPhone,
        password: password.trim(),
      });

      // Update gender if specified
      const student = storageService.getStudentProfile(registration_number);
      if (student) {
        student.gender = gender;
        storageService.saveStudentProfile(student);
      }

      onRegisterSuccess(email, registration_number);
    } catch (err: any) {
      showAlert('Gagal Mendaftar', err.message || 'Gagal mendaftarkan akun baru. Silakan periksa kembali data Anda.', 'error');
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6F5] dark:bg-[#0b1220] flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8" id="sipma-register-page">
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

            <div className="space-y-0.5">
              <h2 className="font-display text-base sm:text-lg font-bold text-emerald-950 dark:text-white">
                Pendaftaran Akun Baru Calon Murid
              </h2>
              <p className="text-xs font-medium text-slate-600 dark:text-white">
                Buat akun untuk memulai pengisian formulir pendaftaran.
              </p>
            </div>
          </div>
          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-800 dark:text-white mb-1.5">Nama Lengkap Siswa *</label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-500 dark:text-white absolute left-3 top-3 pointer-events-none" />
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Sesuai Akta Kelahiran / KK"
                  className="w-full pl-9 pr-3 py-2.5 bg-white dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-white/70 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-600/20 outline-none transition-all"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-800 dark:text-white mb-1.5">Nomor Induk Kependudukan (NIK 16 Digit) *</label>
              <div className="relative">
                <CreditCard className="w-4 h-4 text-slate-500 dark:text-white absolute left-3 top-3 pointer-events-none" />
                <input
                  type="text"
                  maxLength={16}
                  value={nik}
                  onChange={(e) => setNik(e.target.value.replace(/\D/g, ''))}
                  placeholder="Contoh: 3171012345670001"
                  className="w-full pl-9 pr-3 py-2.5 bg-white dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl font-mono tabular-nums text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-white/70 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-600/20 outline-none transition-all"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-800 dark:text-white mb-1.5">Jenis Kelamin *</label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as 'L' | 'P')}
                className="w-full px-3.5 py-2.5 bg-white dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl focus:border-emerald-700 focus:ring-2 focus:ring-emerald-600/20 outline-none font-medium text-slate-900 dark:text-white cursor-pointer transition-all"
              >
                <option value="L">Laki-laki</option>
                <option value="P">Perempuan</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-800 dark:text-white mb-1.5">Email Aktif *</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-500 dark:text-white absolute left-3 top-3 pointer-events-none" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@email.com"
                  className="w-full pl-9 pr-3 py-2.5 bg-white dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-white/70 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-600/20 outline-none transition-all"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-800 dark:text-white mb-1.5">No. WhatsApp / HP Aktif</label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-500 dark:text-white absolute left-3 top-3 pointer-events-none" />
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={PHONE_MAX_DIGITS}
                  pattern={`[0-9]{${PHONE_MIN_DIGITS},${PHONE_MAX_DIGITS}}`}
                  value={phone}
                  onChange={(e) => setPhone(formatPhoneOnChange(e.target.value))}
                  onBlur={() => setPhone(normalizeIndonesianPhone(phone))}
                  placeholder="0812xxxxxxxx"
                  className="w-full pl-9 pr-3 py-2.5 bg-white dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl tabular-nums text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-white/70 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-600/20 outline-none transition-all"
                />
              </div>
              <p className="text-[11px] text-slate-500 dark:text-white mt-1">Hanya angka, {PHONE_MIN_DIGITS}–{PHONE_MAX_DIGITS} digit (contoh: 081234567890).</p>
            </div>

            <div>
              <label className="block font-semibold text-slate-800 dark:text-white mb-1.5">Kata Sandi (Password) *</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 dark:text-white absolute left-3 top-3 pointer-events-none" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="w-full pl-9 pr-10 py-2.5 bg-white dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-white/70 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-600/20 outline-none transition-all"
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
              className="w-full py-3 bg-[#065f46] hover:bg-[#054634] text-white rounded-lg font-semibold text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Daftar & Lanjutkan Pengisian Formulir</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 text-center space-y-2">
            <div className="text-xs font-medium text-slate-600 dark:text-white">Sudah memiliki akun pendaftaran?</div>
            <button
              type="button"
              onClick={onNavigateToLogin}
              className="inline-flex items-center gap-1 text-xs font-bold text-[#065f46] dark:text-emerald-400 hover:underline cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Masuk dengan Akun yang Ada</span>
            </button>
          </div>
          </div>
        </div>
      </div>
    </div>
  );
};
