import React, { useState, useMemo, useEffect } from 'react';
import {
  User as UserType,
  School,
} from '../../types/sipma';
import { storageService } from '../../services/storageService';
import { useFeedback } from '../../context/FeedbackContext';
import { normalizeIndonesianPhone, formatPhoneOnChange } from '../../utils/phone';
import { TablePagination } from '../common/TablePagination';
import {
  Users,
  Building2,
  ShieldCheck,
  KeyRound,
  UserPlus,
  Search,
  CheckCircle2,
  XCircle,
  X,
  Edit3,
  Trash2,
  Copy,
  Check,
  Lock,
  Unlock,
  AlertTriangle,
  Mail,
  Phone,
  Send,
  RefreshCw,
  ExternalLink,
  ShieldAlert,
  HelpCircle,
  FileSpreadsheet,
  Sparkles,
} from 'lucide-react';

interface Props {
  schools: School[];
  onRefreshData?: () => void;
}

export const SchoolAdminManagement: React.FC<Props> = ({ schools, onRefreshData }) => {
  const { showAlert, showToast, showLoading, hideLoading } = useFeedback();

  const [searchQuery, setSearchQuery] = useState('');
  const [schoolFilter, setSchoolFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(25);

  // Modal states
  const [isAddEditModalOpen, setIsAddEditModalOpen] = useState(false);
  const [editingAdmin, setEditingAdmin] = useState<UserType | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    school_id: schools[0]?.school_id || '',
    nip: '',
    position: 'Panitia PPDB Madrasah',
    password: '',
    status: 'active' as 'active' | 'inactive',
  });

  // Reset password modal
  const [resetModalAdmin, setResetModalAdmin] = useState<UserType | null>(null);
  const [customNewPass, setCustomNewPass] = useState('');
  const [resetResult, setResetResult] = useState<{ password: string; admin: UserType } | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  // Delete modal
  const [adminToDelete, setAdminToDelete] = useState<UserType | null>(null);

  // Load all users
  const allUsers = useMemo(() => {
    return storageService.getUsers();
  }, [schools, isAddEditModalOpen, resetModalAdmin, adminToDelete]);

  const schoolAdmins = useMemo(() => {
    return allUsers.filter((u) => u.role === 'admin_sekolah');
  }, [allUsers]);

  // Statistics
  const totalAdmins = schoolAdmins.length;
  const activeAdmins = schoolAdmins.filter((a) => a.status === 'active').length;
  const inactiveAdmins = schoolAdmins.filter((a) => a.status === 'inactive').length;

  const schoolsWithoutAdmin = useMemo(() => {
    return schools.filter((sch) => !schoolAdmins.some((adm) => adm.school_id === sch.school_id));
  }, [schools, schoolAdmins]);

  // Filtered admins
  const filteredAdmins = useMemo(() => {
    return schoolAdmins.filter((adm) => {
      const sch = schools.find((s) => s.school_id === adm.school_id);
      const matchesSearch =
        searchQuery.trim() === '' ||
        adm.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        adm.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (adm.phone && adm.phone.includes(searchQuery)) ||
        (adm.nip && adm.nip.includes(searchQuery)) ||
        (sch?.school_name && sch.school_name.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (sch?.school_code && sch.school_code.toLowerCase().includes(searchQuery.toLowerCase()));

      const matchesSchool = schoolFilter === 'all' || adm.school_id === schoolFilter;
      const matchesStatus = statusFilter === 'all' || adm.status === statusFilter;

      return matchesSearch && matchesSchool && matchesStatus;
    });
  }, [schoolAdmins, schools, searchQuery, schoolFilter, statusFilter]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, schoolFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredAdmins.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedAdmins = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredAdmins.slice(start, start + pageSize);
  }, [filteredAdmins, safePage, pageSize]);

  // Open create modal
  const handleOpenCreateModal = (preselectedSchoolId?: string) => {
    setEditingAdmin(null);
    const targetSchool = preselectedSchoolId || schools[0]?.school_id || '';
    const schoolObj = schools.find((s) => s.school_id === targetSchool);
    const schoolCode = (schoolObj?.school_code || 'madrasah').toLowerCase().replace(/[^a-z0-9]/g, '');

    setFormData({
      name: schoolObj ? `Panitia PPDB ${schoolObj.school_name}` : '',
      email: schoolObj ? `admin@${schoolCode}.sch.id` : '',
      phone: '081234567890',
      school_id: targetSchool,
      nip: '',
      position: 'Ketua Panitia PPDB Madrasah',
      password: `admin${Math.floor(100000 + Math.random() * 900000)}`,
      status: 'active',
    });
    setIsAddEditModalOpen(true);
  };

  // Open edit modal
  const handleOpenEditModal = (admin: UserType) => {
    setEditingAdmin(admin);
    setFormData({
      name: admin.name,
      email: admin.email,
      phone: admin.phone || '',
      school_id: admin.school_id || schools[0]?.school_id || '',
      nip: admin.nip || '',
      position: admin.position || 'Panitia PPDB Madrasah',
      password: '', // Leave blank unless changing
      status: admin.status || 'active',
    });
    setIsAddEditModalOpen(true);
  };

  // Save admin
  const handleSaveAdmin = (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.name.trim()) {
      showAlert('Validasi Gagal', 'Nama lengkap admin wajib diisi.', 'error');
      return;
    }
    if (!formData.email.trim()) {
      showAlert('Validasi Gagal', 'Alamat email login wajib diisi.', 'error');
      return;
    }
    if (!formData.school_id) {
      showAlert('Validasi Gagal', 'Silakan pilih madrasah yang dinaungi admin ini.', 'error');
      return;
    }

    showLoading(
      editingAdmin ? 'Menyimpan perubahan akun admin madrasah...' : 'Membuat akun admin madrasah baru...',
      'Menyimpan data akun ke database server secara realtime...',
      'save'
    );

    setTimeout(async () => {
      const res = storageService.saveSchoolAdminUser({
        user_id: editingAdmin ? editingAdmin.user_id : undefined,
        name: formData.name,
        email: formData.email,
        phone: normalizeIndonesianPhone(formData.phone),
        school_id: formData.school_id,
        nip: formData.nip,
        position: formData.position,
        password: formData.password || undefined,
        status: formData.status,
      });

      await storageService.pushToServerNow();
      hideLoading();

      if (res.success) {
        setIsAddEditModalOpen(false);
        if (onRefreshData) onRefreshData();

        if (!editingAdmin && res.user && res.generatedPassword) {
          // Show credentials ready dialog
          setResetResult({
            password: res.generatedPassword,
            admin: res.user,
          });
        } else {
          showToast(res.message, 'success', 'Berhasil Disimpan');
        }
      } else {
        showAlert('Gagal Menyimpan Akun', res.message, 'error');
      }
    }, 400);
  };

  // Toggle status
  const handleToggleStatus = (admin: UserType) => {
    showLoading('Memperbarui status akses admin...', 'Menyimpan status aktif ke database server realtime...', 'save');
    setTimeout(async () => {
      const res = storageService.toggleUserStatus(admin.user_id);
      await storageService.pushToServerNow();
      hideLoading();
      if (res.success) {
        showToast(res.message, 'info', 'Status Akses Diperbarui');
        if (onRefreshData) onRefreshData();
      } else {
        showAlert('Gagal Mengubah Status', res.message, 'error');
      }
    }, 350);
  };

  // Submit reset password
  const handlePerformReset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetModalAdmin) return;

    showLoading('Mereset kata sandi admin...', 'Menyimpan kata sandi baru ke database server realtime...', 'save');

    setTimeout(async () => {
      const res = storageService.resetSchoolAdminPassword(
        resetModalAdmin.user_id,
        customNewPass.trim() || undefined,
        'Admin Pusat'
      );

      await storageService.pushToServerNow();
      hideLoading();

      if (res.success && res.newPassword && res.user) {
        setResetResult({
          password: res.newPassword,
          admin: res.user,
        });
        setResetModalAdmin(null);
        setCustomNewPass('');
        if (onRefreshData) onRefreshData();
      } else {
        showAlert('Gagal Mereset Password', res.message, 'error');
      }
    }, 400);
  };

  // Delete admin
  const handleDeleteAdmin = () => {
    if (!adminToDelete) return;
    showLoading('Menghapus akun admin...', 'Menghapus data akun dari database secara realtime...', 'delete');
    setTimeout(async () => {
      const res = storageService.deleteUserAccount(adminToDelete.user_id);
      await storageService.pushToServerNow();
      hideLoading();
      if (res.success) {
        showToast(res.message, 'success', 'Akun Terhapus');
        setAdminToDelete(null);
        if (onRefreshData) onRefreshData();
      } else {
        showAlert('Gagal Menghapus', res.message, 'error');
      }
    }, 450);
  };

  // Copy credentials format
  const getCredentialShareText = (admin: UserType, password: string) => {
    const school = schools.find((s) => s.school_id === admin.school_id);
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://sipma.kemenag.go.id';
    return `*KREDENSIAL AKSES ADMIN MADRASAH - SIPMA*\n\n` +
      `Kepada Yth. *${admin.name}*\n` +
      `Madrasah: *${school?.school_name || admin.school_id}*\n` +
      `Jabatan: *${admin.position || 'Panitia PPDB'}*\n\n` +
      `Berikut rincian akun akses masuk ke Portal PPDB Madrasah:\n` +
      `🔗 *Tautan Login:* ${origin}\n` +
      `👤 *Email/Username:* ${admin.email}\n` +
      `🔑 *Kata Sandi:* ${password}\n\n` +
      `_Harap segera masuk dan perbarui kata sandi Anda di menu profil demi keamanan data._\n` +
      `Pusat Layanan PPDB Kemenag`;
  };

  const handleCopyCredentials = (admin: UserType, pass: string) => {
    const text = getCredentialShareText(admin, pass);
    navigator.clipboard.writeText(text).then(() => {
      setCopiedKey(true);
      showToast('Kredensial login berhasil disalin ke clipboard!', 'success');
      setTimeout(() => setCopiedKey(false), 2500);
    });
  };

  const handleSendWhatsApp = (admin: UserType, pass: string) => {
    const text = getCredentialShareText(admin, pass);
    const cleanPhone = (admin.phone || '').replace(/[^0-9]/g, '');
    const phoneWithCountry = cleanPhone.startsWith('0') ? '62' + cleanPhone.substring(1) : cleanPhone;
    const url = `https://wa.me/${phoneWithCountry}?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank');
  };

  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      {/* Quick Stats Grid: Kotak Kecil Rapi Responsif Menyesuaikan Layar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2 w-full">
        <div className="bg-white dark:bg-[#111c2d] p-2 rounded-xl border border-slate-200/90 dark:border-slate-800/80 shadow-2xs text-center flex flex-col justify-center min-w-0">
          <div className="text-[9px] sm:text-[10px] text-slate-500 dark:text-white font-bold uppercase tracking-wider truncate">Total Akun</div>
          <div className="text-base sm:text-xl font-black text-slate-900 dark:text-white leading-tight my-0.5 truncate">{totalAdmins}</div>
          <div className="text-[8px] sm:text-[9px] text-slate-400 dark:text-white font-medium truncate">{schools.length} Madrasah</div>
        </div>

        <div className="bg-white dark:bg-[#111c2d] p-2 rounded-xl border border-slate-200/90 dark:border-slate-800/80 shadow-2xs text-center flex flex-col justify-center min-w-0">
          <div className="text-[9px] sm:text-[10px] text-emerald-700 dark:text-emerald-400 font-bold uppercase tracking-wider truncate">Akun Aktif</div>
          <div className="text-base sm:text-xl font-black text-emerald-600 leading-tight my-0.5 truncate">{activeAdmins}</div>
          <div className="text-[8px] sm:text-[9px] text-teal-600/80 font-medium truncate">Akses Aktif</div>
        </div>

        <div className="bg-white dark:bg-[#111c2d] p-2 rounded-xl border border-slate-200/90 dark:border-slate-800/80 shadow-2xs text-center flex flex-col justify-center min-w-0">
          <div className="text-[9px] sm:text-[10px] text-rose-700 dark:text-rose-400 font-bold uppercase tracking-wider truncate">Terkunci</div>
          <div className="text-base sm:text-xl font-black text-rose-600 leading-tight my-0.5 truncate">{inactiveAdmins}</div>
          <div className="text-[8px] sm:text-[9px] text-rose-500 font-medium truncate">Nonaktif</div>
        </div>

        <div className="bg-white dark:bg-[#111c2d] p-2 rounded-xl border border-slate-200/90 dark:border-slate-800/80 shadow-2xs text-center flex flex-col justify-center min-w-0">
          <div className="text-[9px] sm:text-[10px] text-amber-700 dark:text-amber-400 font-bold uppercase tracking-wider truncate">Tanpa Admin</div>
          <div className="text-base sm:text-xl font-black text-amber-600 leading-tight my-0.5 truncate">{schoolsWithoutAdmin.length}</div>
          <div className="text-[8px] sm:text-[9px] text-amber-600/80 font-medium truncate">Perlu Akun</div>
        </div>
      </div>

      {/* Notice for schools without admin */}
      {schoolsWithoutAdmin.length > 0 && (
        <div className="p-4 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-2xl flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <div className="text-xs font-bold text-amber-900 dark:text-amber-200">
                Ada {schoolsWithoutAdmin.length} madrasah yang belum memiliki akun admin login:
              </div>
              <div className="text-xs text-amber-800 dark:text-amber-300 mt-0.5 flex flex-wrap gap-1.5">
                {schoolsWithoutAdmin.map((s) => (
                  <span key={s.school_id} className="bg-amber-100/80 dark:bg-amber-500/15 px-2 py-0.5 rounded-md font-semibold text-amber-900 dark:text-amber-200">
                    {s.school_name}
                  </span>
                ))}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleOpenCreateModal(schoolsWithoutAdmin[0]?.school_id)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 shadow-xs"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Buat Akun untuk {schoolsWithoutAdmin[0]?.school_name}</span>
          </button>
        </div>
      )}

      {/* Filter and Search Bar (Compact & Practical) */}
      <div className="bg-white dark:bg-[#111c2d] p-2.5 sm:p-3 rounded-xl border border-slate-200 dark:border-slate-800/80 shadow-2xs max-w-full overflow-hidden">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full min-w-0">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-slate-400 dark:text-white absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama admin, email, NIP, HP, madrasah..."
              className="w-full pl-8 pr-3 h-8.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-200 dark:border-slate-800/80 rounded-lg text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-white/70 focus:bg-white dark:focus:bg-[#0e1726] focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
            />
          </div>

          <div className="flex items-center gap-1.5 shrink-0 overflow-x-auto max-w-full w-full sm:w-auto pb-1 sm:pb-0 touch-pan-x flex-nowrap min-w-0">
            <select
              value={schoolFilter}
              onChange={(e) => setSchoolFilter(e.target.value)}
              aria-label="Filter Berdasarkan Madrasah"
              className="h-8.5 px-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-200 dark:border-slate-800/80 rounded-lg text-xs text-slate-700 dark:text-white font-medium focus:bg-white dark:focus:bg-[#0e1726] focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <option value="all">Semua Madrasah ({schools.length})</option>
              {schools.map((s) => (
                <option key={s.school_id} value={s.school_id}>
                  {s.school_name}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              aria-label="Filter Berdasarkan Status Akses"
              className="h-8.5 px-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-200 dark:border-slate-800/80 rounded-lg text-xs text-slate-700 dark:text-white font-medium focus:bg-white dark:focus:bg-[#0e1726] focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <option value="all">Semua Status</option>
              <option value="active">Aktif Saja</option>
              <option value="inactive">Terkunci / Nonaktif</option>
            </select>

            {(searchQuery || schoolFilter !== 'all' || statusFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSchoolFilter('all');
                  setStatusFilter('all');
                }}
                className="h-8.5 px-2.5 bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/25 text-rose-700 dark:text-rose-400 border border-rose-300 dark:border-rose-500/40 rounded-lg text-xs font-bold transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              >
                Reset
              </button>
            )}

            <button
              type="button"
              onClick={() => handleOpenCreateModal()}
              className="inline-flex items-center justify-center w-8.5 h-8.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-all shadow-xs cursor-pointer shrink-0 ml-auto active:scale-95"
              title="Tambah Akun Admin Madrasah Baru"
              aria-label="Tambah Akun Admin Madrasah"
            >
              <UserPlus className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Admin Accounts Table */}
      <div className="bg-white dark:bg-[#111c2d] rounded-2xl border border-slate-200 dark:border-slate-800/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-[#0e1726] border-b border-slate-200 dark:border-slate-800/80 text-[11px] font-bold text-slate-600 dark:text-white uppercase tracking-wider">
                <th className="py-3 px-4">Admin Madrasah</th>
                <th className="py-3 px-4">Madrasah Naungan</th>
                <th className="py-3 px-4">Kredensial & Kontak</th>
                <th className="py-3 px-4">Status Akses</th>
                <th className="py-3 px-4 text-right whitespace-nowrap min-w-[210px]">Aksi & Kontrol</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {filteredAdmins.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-500 dark:text-white">
                    <Users className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                    <p className="font-bold text-slate-700 dark:text-white">Tidak ada akun admin madrasah ditemukan</p>
                    <p className="text-xs text-slate-400 dark:text-white mt-0.5">
                      {searchQuery || schoolFilter !== 'all' || statusFilter !== 'all'
                        ? 'Coba sesuaikan kata kunci pencarian atau filter Anda.'
                        : 'Klik tombol "Tambah Akun Admin Madrasah" untuk mendaftarkan panitia.'}
                    </p>
                  </td>
                </tr>
              ) : (
                paginatedAdmins.map((admin) => {
                  const school = schools.find((s) => s.school_id === admin.school_id);
                  const isActive = admin.status === 'active';

                  return (
                    <tr key={admin.user_id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 font-black text-xs flex items-center justify-center border border-emerald-200 dark:border-emerald-500/30 shrink-0">
                            {admin.name.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div className="font-bold text-slate-900 dark:text-white leading-snug">{admin.name}</div>
                            <div className="text-[11px] text-slate-500 dark:text-white">
                              {admin.position || 'Panitia PPDB'}
                              {admin.nip ? ` • NIP: ${admin.nip}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2">
                          <Building2 className="w-4 h-4 text-slate-400 dark:text-white shrink-0" />
                          <div>
                            <div className="font-bold text-slate-800 dark:text-white">
                              {school?.school_name || admin.school_id || 'Belum Terhubung'}
                            </div>
                            <div className="text-[10px] text-slate-400 dark:text-white font-mono">
                              Kode: {school?.school_code || '-'} • NPSN: {school?.npsn || '-'}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5 text-slate-700 dark:text-white font-mono text-[11px]">
                            <Mail className="w-3.5 h-3.5 text-slate-400 dark:text-white" />
                            <span>{admin.email}</span>
                          </div>
                          {admin.phone && (
                            <div className="flex items-center gap-1.5 text-slate-500 dark:text-white text-[11px]">
                              <Phone className="w-3.5 h-3.5 text-slate-400 dark:text-white" />
                              <span>{admin.phone}</span>
                            </div>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(admin)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors cursor-pointer ${
                              isActive
                                ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30 hover:bg-emerald-100 dark:hover:bg-emerald-500/25'
                                : 'bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-500/30 hover:bg-rose-100 dark:hover:bg-rose-500/25'
                            }`}
                            title={isActive ? 'Klik untuk memblokir/menonaktifkan akses' : 'Klik untuk mengaktifkan kembali akses'}
                          >
                            {isActive ? (
                              <>
                                <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                <span>Aktif</span>
                              </>
                            ) : (
                              <>
                                <XCircle className="w-3 h-3 text-rose-600" />
                                <span>Terkunci</span>
                              </>
                            )}
                          </button>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap min-w-[210px]">
                        <div className="inline-flex items-center justify-end gap-1.5 shrink-0">
                          {/* Reset Password Button */}
                          <button
                            type="button"
                            onClick={() => {
                              setResetModalAdmin(admin);
                              setCustomNewPass('');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-amber-50 dark:bg-amber-500/10 hover:bg-amber-100 dark:hover:bg-amber-500/25 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40 rounded-lg text-xs font-bold transition-all shadow-2xs cursor-pointer shrink-0 active:scale-95"
                            title="Reset Kata Sandi Akun Admin Ini"
                          >
                            <KeyRound className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                            <span>Reset Sandi</span>
                          </button>

                          {/* Edit Admin */}
                          <button
                            type="button"
                            onClick={() => handleOpenEditModal(admin)}
                            className="w-8 h-8 inline-flex items-center justify-center bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg transition-all shadow-2xs cursor-pointer shrink-0 active:scale-95"
                            title="Edit Data Admin"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>

                          {/* Delete Admin */}
                          <button
                            type="button"
                            onClick={() => setAdminToDelete(admin)}
                            className="w-8 h-8 inline-flex items-center justify-center bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/25 text-rose-600 border border-rose-300 dark:border-rose-500/40 rounded-lg transition-all shadow-2xs cursor-pointer shrink-0 active:scale-95"
                            title="Hapus Akun Admin Ini"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <TablePagination
          totalItems={filteredAdmins.length}
          currentPage={safePage}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel="admin madrasah"
        />
      </div>

      {/* MODAL: Tambah / Edit Akun Admin */}
      {isAddEditModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200 overflow-y-auto">
          <div className="bg-white dark:bg-[#111c2d] rounded-2xl max-w-lg w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 dark:border-slate-800/80 overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-5 sm:px-6 py-4 bg-white dark:bg-[#111c2d] shrink-0">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 rounded-xl">
                  <UserPlus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {editingAdmin ? 'Edit Akun Admin Madrasah' : 'Tambah Akun Admin Madrasah'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-white">
                    {editingAdmin
                      ? 'Perbarui hak akses dan data kontak admin madrasah.'
                      : 'Buat akun login baru untuk panitia/operator madrasah.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAddEditModalOpen(false)}
                className="p-1.5 text-slate-400 dark:text-white hover:text-slate-600 dark:hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAdmin} className="flex-1 flex flex-col min-h-0 overflow-hidden">
              <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">
                  Madrasah Naungan <span className="text-rose-500">*</span>
                </label>
                <select
                  value={formData.school_id}
                  onChange={(e) => setFormData({ ...formData, school_id: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-200 dark:border-slate-800/80 rounded-xl text-xs text-slate-800 dark:text-white focus:bg-white dark:focus:bg-[#0e1726] focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                  required
                >
                  <option value="" disabled>-- Pilih Madrasah --</option>
                  {schools.map((s) => (
                    <option key={s.school_id} value={s.school_id}>
                      {s.school_name} ({s.school_code || s.school_id})
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500 dark:text-white mt-1">
                  Pilih madrasah yang dinaungi admin ini. Jika madrasah baru belum terdaftar, tambahkan terlebih dahulu melalui <strong>Tab 'Madrasah' &gt; Tambah Madrasah Baru</strong>.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">
                  Nama Lengkap Admin / Operator <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="Contoh: Drs. H. Ahmad Dahlan / Panitia PPDB MAN 1"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-200 dark:border-slate-800/80 rounded-xl text-xs text-slate-800 dark:text-white focus:bg-white dark:focus:bg-[#0e1726] focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">
                    Email (Username Login) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="admin@man1jakarta.sch.id"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-200 dark:border-slate-800/80 rounded-xl text-xs text-slate-800 dark:text-white focus:bg-white dark:focus:bg-[#0e1726] focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 font-mono"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">
                    Nomor WhatsApp / HP
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={13}
                    pattern="[0-9]{10,13}"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: formatPhoneOnChange(e.target.value) })}
                    onBlur={() => setFormData({ ...formData, phone: normalizeIndonesianPhone(formData.phone) })}
                    placeholder="081234567890"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-200 dark:border-slate-800/80 rounded-xl text-xs text-slate-800 dark:text-white focus:bg-white dark:focus:bg-[#0e1726] focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">
                    Jabatan / Posisi
                  </label>
                  <input
                    type="text"
                    value={formData.position}
                    onChange={(e) => setFormData({ ...formData, position: e.target.value })}
                    placeholder="Ketua Panitia PPDB / Operator"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-200 dark:border-slate-800/80 rounded-xl text-xs text-slate-800 dark:text-white focus:bg-white dark:focus:bg-[#0e1726] focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">
                    NIP / NIK (Opsional)
                  </label>
                  <input
                    type="text"
                    value={formData.nip}
                    onChange={(e) => setFormData({ ...formData, nip: e.target.value })}
                    placeholder="198001012005011001"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-200 dark:border-slate-800/80 rounded-xl text-xs text-slate-800 dark:text-white focus:bg-white dark:focus:bg-[#0e1726] focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">
                  {editingAdmin ? 'Ganti Password (Kosongkan jika tidak diubah)' : 'Kata Sandi Awal'}
                </label>
                <input
                  type="text"
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  placeholder={editingAdmin ? 'Masukkan kata sandi baru...' : 'Otomatis di-generate jika dikosongkan'}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-200 dark:border-slate-800/80 rounded-xl text-xs text-slate-800 dark:text-white focus:bg-white dark:focus:bg-[#0e1726] focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">
                  Status Akses Akun
                </label>
                <select
                  value={formData.status}
                  onChange={(e) => setFormData({ ...formData, status: e.target.value as any })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-200 dark:border-slate-800/80 rounded-xl text-xs text-slate-800 dark:text-white focus:bg-white dark:focus:bg-[#0e1726] focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 font-bold"
                >
                  <option value="active">Aktif (Dapat Login)</option>
                  <option value="inactive">Non-Aktif / Terkunci (Diblokir)</option>
                </select>
              </div>
            </div>

              <div className="flex items-center justify-end gap-2 px-5 sm:px-6 py-3.5 bg-slate-50 dark:bg-[#0e1726] border-t border-slate-100 dark:border-slate-800 shrink-0 rounded-b-2xl">
                <button
                  type="button"
                  onClick={() => setIsAddEditModalOpen(false)}
                  className="px-4 py-2 bg-white dark:bg-[#111c2d] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800/80 text-slate-700 dark:text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-xs"
                >
                  {editingAdmin ? 'Simpan Perubahan' : 'Buat Akun Admin'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Form Reset Kata Sandi */}
      {resetModalAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white dark:bg-[#111c2d] rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800/80 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                <KeyRound className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">Reset Kata Sandi Admin</h3>
                <p className="text-xs text-slate-500 dark:text-white">{resetModalAdmin.name} ({resetModalAdmin.email})</p>
              </div>
            </div>

            <form onSubmit={handlePerformReset} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">
                  Kata Sandi Baru (Opsional)
                </label>
                <input
                  type="text"
                  value={customNewPass}
                  onChange={(e) => setCustomNewPass(e.target.value)}
                  placeholder="Kosongkan untuk kata sandi acak otomatis..."
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-200 dark:border-slate-800/80 rounded-xl text-xs text-slate-800 dark:text-white focus:bg-white dark:focus:bg-[#0e1726] focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 font-mono"
                />
                <p className="text-[11px] text-slate-400 dark:text-white mt-1">
                  Jika dikosongkan, sistem akan membuatkan kata sandi acak yang aman (misal: adm829104).
                </p>
                  <button
                    type="button"
                    onClick={() => {
                      const res = storageService.resetSchoolAdminPassword(
                        resetModalAdmin.user_id,
                        undefined,
                        'Admin Pusat'
                      );
                      if (res.success && res.newPassword && res.user) {
                        setResetResult({
                          password: res.newPassword,
                          admin: res.user,
                        });
                        setResetModalAdmin(null);
                        setCustomNewPass('');
                        if (onRefreshData) onRefreshData();
                      } else {
                        showAlert('Gagal Mereset Password', res.message, 'error');
                      }
                    }}
                    className="w-full mt-2 py-2 px-3 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs text-xs"
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>🔑 Reset Sandi Otomatis Sekarang (1-Klik)</span>
                  </button>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setResetModalAdmin(null)}
                  className="px-4 py-2 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-xs"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Proses Reset Sandi</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Hasil Reset & Bagikan Kredensial */}
      {resetResult && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white dark:bg-[#111c2d] rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800/80 space-y-4 text-center">
            <div className="mx-auto w-12 h-12 rounded-2xl bg-emerald-100 dark:bg-emerald-500/15 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6" />
            </div>

            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Kata Sandi Berhasil Disetel!</h3>
              <p className="text-xs text-slate-500 dark:text-white mt-1">
                Kredensial login untuk <strong>{resetResult.admin.name}</strong> siap digunakan.
              </p>
            </div>

            <div className="p-3.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-200 dark:border-slate-800/80 rounded-xl text-left font-mono text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-400 dark:text-white">Email/Username:</span>
                <span className="font-bold text-slate-800 dark:text-white">{resetResult.admin.email}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 dark:text-white">Kata Sandi Baru:</span>
                <span className="font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-500/30">
                  {resetResult.password}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2">
              <button
                type="button"
                onClick={() => handleCopyCredentials(resetResult.admin, resetResult.password)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                {copiedKey ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedKey ? 'Disalin!' : 'Salin Kredensial'}</span>
              </button>

              <button
                type="button"
                onClick={() => handleSendWhatsApp(resetResult.admin, resetResult.password)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Kirim WhatsApp</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setResetResult(null)}
              className="w-full py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      {/* MODAL: Konfirmasi Hapus Admin */}
      {adminToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white dark:bg-[#111c2d] rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800/80 space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-rose-100 dark:bg-rose-500/15 text-rose-600 flex items-center justify-center">
              <AlertTriangle className="w-6 h-6" />
            </div>

            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Hapus Akun Admin Madrasah?</h3>
              <p className="text-xs text-slate-600 dark:text-white mt-1 leading-relaxed">
                Anda akan menghapus akun <strong>{adminToDelete.name}</strong> ({adminToDelete.email}).
                Pengguna ini tidak akan dapat login lagi ke sistem PPDB madrasah.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setAdminToDelete(null)}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleDeleteAdmin}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-xs"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Ya, Hapus Akun</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
