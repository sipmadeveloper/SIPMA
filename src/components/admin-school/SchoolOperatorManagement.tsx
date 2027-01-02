import React, { useState, useMemo } from 'react';
import {
  UserCheck,
  UserPlus,
  Search,
  KeyRound,
  Trash2,
  Edit2,
  CheckCircle2,
  XCircle,
  Copy,
  Check,
  Shield,
  Phone,
  Mail,
  FileCheck2,
  AlertTriangle,
  Award,
  Share2,
  Sparkles,
} from 'lucide-react';
import { User as UserType, School } from '../../types/sipma';
import { storageService } from '../../services/storageService';
import { useFeedback } from '../../context/FeedbackContext';
import { normalizeIndonesianPhone, formatPhoneOnChange } from '../../utils/phone';

interface Props {
  school: School;
  currentUser?: UserType | null;
  onRefreshData?: () => void;
}

export const SchoolOperatorManagement: React.FC<Props> = ({
  school,
  currentUser,
  onRefreshData,
}) => {
  const { showToast, showAlert, showConfirm, showLoading, hideLoading } = useFeedback();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // Modal states
  const [isAddEditModalOpen, setIsAddEditModalOpen] = useState(false);
  const [editingOperator, setEditingOperator] = useState<UserType | null>(null);

  // Form states
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    nip: '',
    position: 'Operator Seleksi & Verifikasi PPDB',
    password: '',
    status: 'active' as 'active' | 'inactive',
  });

  // Reset Password Modal
  const [resetModalOperator, setResetModalOperator] = useState<UserType | null>(null);
  const [customNewPass, setCustomNewPass] = useState('');

  // Result dialog for showing newly generated or reset credentials
  const [credentialsModal, setCredentialsModal] = useState<{
    operator: UserType;
    password?: string;
    isNew: boolean;
  } | null>(null);

  const [copiedKey, setCopiedKey] = useState(false);

  // Fetch operators belonging to this school
  const allUsers = storageService.getUsers();
  const schoolOperators = useMemo(() => {
    return allUsers.filter(
      (u) => u.role === 'operator_sekolah' && u.school_id === school.school_id
    );
  }, [allUsers, school.school_id]);

  // Filtered operators
  const filteredOperators = useMemo(() => {
    return schoolOperators.filter((op) => {
      const matchesSearch =
        searchQuery.trim() === '' ||
        op.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        op.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (op.nip && op.nip.includes(searchQuery)) ||
        (op.phone && op.phone.includes(searchQuery)) ||
        (op.position && op.position.toLowerCase().includes(searchQuery.toLowerCase()));

      const matchesStatus =
        statusFilter === 'all' || op.status === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [schoolOperators, searchQuery, statusFilter]);

  const activeCount = schoolOperators.filter((op) => op.status === 'active').length;
  const inactiveCount = schoolOperators.filter((op) => op.status === 'inactive').length;

  // Open Create Modal
  const handleOpenCreateModal = () => {
    setEditingOperator(null);
    setFormData({
      name: '',
      email: '',
      phone: '',
      nip: '',
      position: 'Operator Seleksi & Verifikasi PPDB',
      password: '',
      status: 'active',
    });
    setIsAddEditModalOpen(true);
  };

  // Open Edit Modal
  const handleOpenEditModal = (operator: UserType) => {
    setEditingOperator(operator);
    setFormData({
      name: operator.name,
      email: operator.email,
      phone: operator.phone || '',
      nip: operator.nip || '',
      position: operator.position || 'Operator Seleksi & Verifikasi PPDB',
      password: '',
      status: operator.status || 'active',
    });
    setIsAddEditModalOpen(true);
  };

  // Save Operator
  const handleSaveOperator = (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.name.trim()) {
      showAlert('Validasi Gagal', 'Nama lengkap operator wajib diisi.', 'error');
      return;
    }
    if (!formData.email.trim()) {
      showAlert('Validasi Gagal', 'Alamat email login wajib diisi.', 'error');
      return;
    }

    showLoading(
      editingOperator ? 'Menyimpan data operator madrasah...' : 'Membuat akun operator baru...',
      'Menyimpan data akun ke database server secara realtime...',
      'save'
    );

    setTimeout(async () => {
      const res = storageService.saveSchoolOperatorUser(
        {
          user_id: editingOperator ? editingOperator.user_id : undefined,
          name: formData.name,
          email: formData.email,
          phone: normalizeIndonesianPhone(formData.phone),
          school_id: school.school_id,
          nip: formData.nip,
          position: formData.position,
          password: formData.password || undefined,
          status: formData.status,
        },
        currentUser?.name || 'Admin Madrasah'
      );

      await storageService.pushToServerNow();
      hideLoading();

      if (res.success && res.user) {
        setIsAddEditModalOpen(false);
        if (onRefreshData) onRefreshData();

        if (!editingOperator) {
          // Show credentials ready dialog with copyable login info
          setCredentialsModal({
            operator: res.user,
            password: res.generatedPassword,
            isNew: true,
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
  const handleToggleStatus = (operator: UserType) => {
    showLoading('Memperbarui status operator...', 'Menyimpan status aktif akun di database server realtime...', 'save');
    setTimeout(async () => {
      const res = storageService.toggleUserStatus(operator.user_id);
      await storageService.pushToServerNow();
      hideLoading();
      if (res.success) {
        showToast(res.message, 'info', 'Status Operator Diperbarui');
        if (onRefreshData) onRefreshData();
      } else {
        showAlert('Gagal Mengubah Status', res.message, 'error');
      }
    }, 350);
  };

  // Perform Reset Password
  const handlePerformReset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetModalOperator) return;

    showLoading('Mereset kata sandi operator...', 'Menyimpan kredensial baru ke database server realtime...', 'save');

    setTimeout(async () => {
      const res = storageService.resetSchoolOperatorPassword(
        resetModalOperator.user_id,
        customNewPass.trim() || undefined,
        currentUser?.name || 'Admin Madrasah'
      );

      await storageService.pushToServerNow();
      hideLoading();

      if (res.success && res.user && res.newPassword) {
        setCredentialsModal({
          operator: res.user,
          password: res.newPassword,
          isNew: false,
        });
        setResetModalOperator(null);
        setCustomNewPass('');
        if (onRefreshData) onRefreshData();
      } else {
        showAlert('Gagal Mereset Kata Sandi', res.message, 'error');
      }
    }, 400);
  };

  // Delete operator
  const handleDeleteOperator = (operator: UserType) => {
    showConfirm(
      'Hapus Akun Operator',
      `Apakah Anda yakin ingin menghapus akun operator "${operator.name}" (${operator.email})? Operator tidak akan dapat lagi masuk untuk membantu verifikasi dan seleksi pendaftar.`,
      () => {
        showLoading('Menghapus akun operator...', 'Menghapus data akun dan akses dari database secara realtime...', 'delete');
        setTimeout(async () => {
          const res = storageService.deleteUserAccount(operator.user_id);
          await storageService.pushToServerNow();
          hideLoading();
          if (res.success) {
            showToast(res.message, 'success', 'Akun Operator Dihapus');
            if (onRefreshData) onRefreshData();
          } else {
            showAlert('Gagal Menghapus Akun', res.message, 'error');
          }
        }, 450);
      },
      {
        type: 'warning',
        confirmLabel: 'Ya, Hapus Akun',
        cancelLabel: 'Batal',
      }
    );
  };

  // Copy text helper
  const handleCopyCredentials = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(true);
    showToast('Informasi login akun operator disalin ke papan klip.', 'success');
    setTimeout(() => setCopiedKey(false), 2500);
  };

  const isCurrentAdmin = currentUser?.role === 'admin_sekolah' || currentUser?.role === 'admin_pusat';

  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      {/* Quick Stats Grid: Kotak Kecil Rapi 1 Baris Menyamping */}
      <div className="grid grid-cols-3 gap-1.5 sm:gap-2 w-full">
        <div className="bg-white dark:bg-[#111c2d] p-2 rounded-xl border border-slate-200/90 dark:border-slate-800/80 shadow-2xs text-center flex flex-col justify-center min-w-0">
          <div className="text-[9px] sm:text-[10px] text-slate-500 dark:text-white font-bold uppercase tracking-wider truncate">Total Operator</div>
          <div className="text-base sm:text-xl font-black text-slate-900 dark:text-white leading-tight my-0.5 truncate">{schoolOperators.length}</div>
          <div className="text-[8px] sm:text-[9px] text-slate-400 dark:text-white font-medium truncate">Tim Panitia</div>
        </div>

        <div className="bg-white dark:bg-[#111c2d] p-2 rounded-xl border border-slate-200/90 dark:border-slate-800/80 shadow-2xs text-center flex flex-col justify-center min-w-0">
          <div className="text-[9px] sm:text-[10px] text-teal-700 font-bold uppercase tracking-wider truncate">Operator Aktif</div>
          <div className="text-base sm:text-xl font-black text-teal-600 leading-tight my-0.5 truncate">{activeCount}</div>
          <div className="text-[8px] sm:text-[9px] text-teal-600/80 font-medium truncate">Akses Aktif</div>
        </div>

        <div className="bg-white dark:bg-[#111c2d] p-2 rounded-xl border border-slate-200/90 dark:border-slate-800/80 shadow-2xs text-center flex flex-col justify-center min-w-0">
          <div className="text-[9px] sm:text-[10px] text-rose-700 dark:text-rose-400 font-bold uppercase tracking-wider truncate">Ditangguhkan</div>
          <div className="text-base sm:text-xl font-black text-rose-600 leading-tight my-0.5 truncate">{inactiveCount}</div>
          <div className="text-[8px] sm:text-[9px] text-rose-500 font-medium truncate">Nonaktif</div>
        </div>
      </div>

      {/* Search, Filter & Action Bar */}
      <div className="bg-white dark:bg-[#111c2d] p-2.5 sm:p-3 rounded-xl border border-slate-200 dark:border-slate-800/80 shadow-2xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 max-w-full overflow-hidden">
        <div className="relative flex-1 min-w-0">
          <Search className="w-3.5 h-3.5 text-slate-400 dark:text-white absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama operator, email, NIP, HP, atau tugas..."
            className="w-full pl-8 pr-3 h-8.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-200 dark:border-slate-800/80 rounded-lg text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-white/70 focus:bg-white dark:focus:bg-[#0e1726] focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 transition-all"
          />
        </div>

        <div className="flex items-center gap-1.5 shrink-0 overflow-x-auto max-w-full w-full sm:w-auto pb-1 sm:pb-0 touch-pan-x flex-nowrap min-w-0">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            aria-label="Filter status akses operator"
            className="h-8.5 px-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-200 dark:border-slate-800/80 rounded-lg text-xs text-slate-700 dark:text-white font-medium focus:bg-white dark:focus:bg-[#0e1726] focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 cursor-pointer shrink-0 whitespace-nowrap"
          >
            <option value="all">Semua Status ({schoolOperators.length})</option>
            <option value="active">Hanya Aktif ({activeCount})</option>
            <option value="inactive">Ditangguhkan ({inactiveCount})</option>
          </select>

          {(searchQuery || statusFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('all');
              }}
              className="h-8.5 px-2.5 bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/25 text-rose-700 dark:text-rose-400 border border-rose-300 dark:border-rose-500/40 rounded-lg text-xs font-bold transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            >
              Reset
            </button>
          )}

          {isCurrentAdmin && (
            <button
              type="button"
              onClick={handleOpenCreateModal}
              className="inline-flex items-center justify-center w-8.5 h-8.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-all shadow-xs cursor-pointer shrink-0 ml-auto active:scale-95"
              title="Tambah Akun Operator Madrasah Baru"
              aria-label="Tambah Operator"
            >
              <UserPlus className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Operators List / Table */}
      <div className="bg-white dark:bg-[#111c2d] rounded-2xl border border-slate-200 dark:border-slate-800/80 shadow-xs overflow-hidden">
        {filteredOperators.length === 0 ? (
          <div className="py-16 px-4 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800/80 flex items-center justify-center mx-auto text-slate-400 dark:text-white">
              <UserCheck className="w-6 h-6" />
            </div>
            <div className="text-sm font-bold text-slate-800 dark:text-white">
              {searchQuery || statusFilter !== 'all'
                ? 'Tidak ada akun operator yang sesuai dengan kriteria pencarian'
                : 'Belum Ada Akun Operator Madrasah'}
            </div>
            <p className="text-xs text-slate-500 dark:text-white max-w-md mx-auto">
              {searchQuery || statusFilter !== 'all'
                ? 'Silakan coba sesuaikan kata kunci pencarian atau bersihkan filter status.'
                : 'Tambahkan akun operator pertama Anda untuk mendelegasikan tugas verifikasi berkas dan proses seleksi calon murid.'}
            </p>
            {isCurrentAdmin && !searchQuery && statusFilter === 'all' && (
              <button
                type="button"
                onClick={handleOpenCreateModal}
                className="inline-flex items-center gap-2 px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-xs mt-2"
              >
                <UserPlus className="w-4 h-4" />
                <span>Tambah Operator Sekarang</span>
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/80 dark:bg-[#0e1726]/80 text-slate-500 dark:text-white font-bold uppercase tracking-wider text-[10px] border-b border-slate-200 dark:border-slate-800/80">
                <tr>
                  <th className="py-3 px-4">Operator & Tugas</th>
                  <th className="py-3 px-4">Email Login</th>
                  <th className="py-3 px-4">Kontak / NIP</th>
                  <th className="py-3 px-4">Status Akses</th>
                  <th className="py-3 px-4">Wewenang Seleksi</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap min-w-[190px]">Tindakan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredOperators.map((operator) => {
                  const isActive = operator.status === 'active';
                  return (
                    <tr key={operator.user_id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors">
                      {/* Operator Info */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-teal-100 dark:bg-teal-500/15 text-teal-800 dark:text-teal-300 flex items-center justify-center font-bold text-sm shrink-0">
                            {operator.name.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div className="font-bold text-slate-900 dark:text-white">{operator.name}</div>
                            <div className="text-[11px] text-teal-700 font-semibold flex items-center gap-1 mt-0.5">
                              <Award className="w-3 h-3" />
                              <span>{operator.position || 'Operator Seleksi & Verifikasi'}</span>
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Email */}
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-800 dark:text-white flex items-center gap-1.5">
                          <Mail className="w-3.5 h-3.5 text-slate-400 dark:text-white" />
                          <span>{operator.email}</span>
                        </div>
                        <div className="text-[10px] text-slate-400 dark:text-white mt-0.5">
                          ID: {operator.user_id}
                        </div>
                      </td>

                      {/* Contact / NIP */}
                      <td className="py-3 px-4">
                        {operator.phone ? (
                          <div className="text-slate-700 dark:text-white flex items-center gap-1.5 font-medium">
                            <Phone className="w-3 h-3 text-slate-400 dark:text-white" />
                            <span>{operator.phone}</span>
                          </div>
                        ) : (
                          <span className="text-slate-400 dark:text-white italic text-[11px]">Tanpa nomor HP</span>
                        )}
                        {operator.nip && (
                          <div className="text-[11px] text-slate-500 dark:text-white mt-0.5">
                            NIP: {operator.nip}
                          </div>
                        )}
                      </td>

                      {/* Status */}
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                            isActive
                              ? 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30'
                              : 'bg-rose-100 dark:bg-rose-500/15 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30'
                          }`}
                        >
                          {isActive ? (
                            <>
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                              <span>Aktif</span>
                            </>
                          ) : (
                            <>
                              <XCircle className="w-3 h-3 text-rose-600" />
                              <span>Ditangguhkan</span>
                            </>
                          )}
                        </span>
                      </td>

                      {/* Permissions Badge */}
                      <td className="py-3 px-4">
                        <div className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-white rounded-lg text-[11px] font-medium">
                          <FileCheck2 className="w-3 h-3 text-teal-600" />
                          <span>Verifikasi & Kelulusan</span>
                        </div>
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 text-right whitespace-nowrap min-w-[190px]">
                        {isCurrentAdmin ? (
                          <div className="inline-flex items-center justify-end gap-1.5 shrink-0">
                            {/* Reset Password */}
                            <button
                              type="button"
                              onClick={() => {
                                setResetModalOperator(operator);
                                setCustomNewPass('');
                              }}
                              className="w-8 h-8 inline-flex items-center justify-center bg-amber-50 dark:bg-amber-500/10 hover:bg-amber-100 dark:hover:bg-amber-500/25 text-amber-700 dark:text-amber-400 border border-amber-300 dark:border-amber-500/40 rounded-lg transition-all shadow-2xs cursor-pointer shrink-0 active:scale-95"
                              title="Reset kata sandi akun operator"
                            >
                              <KeyRound className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                            </button>

                            {/* Edit */}
                            <button
                              type="button"
                              onClick={() => handleOpenEditModal(operator)}
                              className="w-8 h-8 inline-flex items-center justify-center bg-teal-50 dark:bg-teal-500/10 hover:bg-teal-100 text-teal-700 border border-teal-300 rounded-lg transition-all shadow-2xs cursor-pointer shrink-0 active:scale-95"
                              title="Edit data operator"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>

                            {/* Toggle Status */}
                            <button
                              type="button"
                              onClick={() => handleToggleStatus(operator)}
                              className={`w-8 h-8 inline-flex items-center justify-center rounded-lg border transition-all shadow-2xs cursor-pointer shrink-0 active:scale-95 ${
                                isActive
                                  ? 'bg-rose-50 dark:bg-rose-500/10 text-rose-600 border-rose-200 dark:border-rose-500/30 hover:bg-rose-100 dark:hover:bg-rose-500/25'
                                  : 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 border-emerald-200 dark:border-emerald-500/30 hover:bg-emerald-100 dark:hover:bg-emerald-500/25'
                              }`}
                              title={isActive ? 'Tangguhkan akses operator' : 'Aktifkan kembali akses operator'}
                            >
                              {isActive ? <XCircle className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                            </button>

                            {/* Delete */}
                            <button
                              type="button"
                              onClick={() => handleDeleteOperator(operator)}
                              className="w-8 h-8 inline-flex items-center justify-center bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/25 text-rose-600 border border-rose-300 dark:border-rose-500/40 rounded-lg transition-all shadow-2xs cursor-pointer shrink-0 active:scale-95"
                              title="Hapus akun operator permanen"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400 dark:text-white italic">Rekan Kerja</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ================= MODAL: ADD / EDIT OPERATOR ================= */}
      {isAddEditModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
          <div className="bg-white dark:bg-[#111c2d] rounded-2xl max-w-lg w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 dark:border-slate-800/80 overflow-hidden animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-[#111c2d] shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-teal-100 dark:bg-teal-500/15 text-teal-800 dark:text-teal-300 rounded-xl">
                  {editingOperator ? <Edit2 className="w-5 h-5" /> : <UserPlus className="w-5 h-5" />}
                </div>
                <div>
                  <h3 className="font-black text-slate-900 dark:text-white text-base">
                    {editingOperator ? 'Perbarui Data Operator' : 'Tambah Akun Operator Madrasah'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-white">
                    {school.school_name} &bull; Wewenang Seleksi &amp; Verifikasi
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAddEditModalOpen(false)}
                className="p-1.5 text-slate-400 dark:text-white hover:text-slate-600 dark:hover:text-white rounded-lg cursor-pointer"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveOperator} className="flex-1 flex flex-col min-h-0 overflow-hidden">
              <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4 text-xs">
              {/* Name */}
              <div>
                <label className="block font-bold text-slate-700 dark:text-white mb-1">
                  Nama Lengkap Operator <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="Contoh: Ahmad Fauzi, S.Pd"
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-200 dark:border-slate-800/80 rounded-xl focus:ring-2 focus:ring-teal-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none font-medium text-slate-900 dark:text-white"
                  required
                />
              </div>

              {/* Email */}
              <div>
                <label className="block font-bold text-slate-700 dark:text-white mb-1">
                  Email Login Operator <span className="text-rose-600">*</span>
                </label>
                <input
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  placeholder="Contoh: operator1.man1@madrasah.id"
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-200 dark:border-slate-800/80 rounded-xl focus:ring-2 focus:ring-teal-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none font-medium text-slate-900 dark:text-white"
                  required
                />
                <p className="text-[10px] text-slate-500 dark:text-white mt-1">
                  Digunakan untuk masuk ke sistem pada tab login "Admin & Operator".
                </p>
              </div>

              {/* Phone & NIP in 2 cols */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-white mb-1">Nomor WhatsApp / HP</label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={13}
                    pattern="[0-9]{10,13}"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: formatPhoneOnChange(e.target.value) })}
                    onBlur={() => setFormData({ ...formData, phone: normalizeIndonesianPhone(formData.phone) })}
                    placeholder="Contoh: 081234567890"
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-200 dark:border-slate-800/80 rounded-xl focus:ring-2 focus:ring-teal-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none font-medium text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-white mb-1">NIP / NUPTK / No. Pegawai</label>
                  <input
                    type="text"
                    value={formData.nip}
                    onChange={(e) => setFormData({ ...formData, nip: e.target.value })}
                    placeholder="Opsional (18 digit jika PNS)"
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-200 dark:border-slate-800/80 rounded-xl focus:ring-2 focus:ring-teal-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none font-medium text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {/* Position / Role Responsibility */}
              <div>
                <label className="block font-bold text-slate-700 dark:text-white mb-1">Tugas / Spesialisasi Panitia</label>
                <select
                  value={formData.position}
                  onChange={(e) => setFormData({ ...formData, position: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-200 dark:border-slate-800/80 rounded-xl focus:ring-2 focus:ring-teal-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none font-medium text-slate-900 dark:text-white"
                >
                  <option value="Operator Seleksi & Verifikasi PPDB">Operator Seleksi & Verifikasi PPDB (Lengkap)</option>
                  <option value="Operator Verifikasi Berkas Persyaratan">Operator Verifikasi Berkas Persyaratan</option>
                  <option value="Operator Seleksi & Penetapan Kelulusan">Operator Seleksi & Penetapan Kelulusan</option>
                  <option value="Operator Informasi & Layanan Pendaftar">Operator Informasi & Layanan Pendaftar</option>
                  <option value="Staf Panitia PPDB Madrasah">Staf Panitia PPDB Madrasah</option>
                </select>
              </div>

              {/* Password */}
              <div>
                <label className="block font-bold text-slate-700 dark:text-white mb-1">
                  {editingOperator ? 'Kata Sandi Baru (Kosongkan jika tidak ingin diubah)' : 'Kata Sandi Awal (Opsional)'}
                </label>
                <input
                  type="text"
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  placeholder={
                    editingOperator
                      ? 'Biarkan kosong untuk mempertahankan kata sandi lama...'
                      : 'Kosongkan untuk membuat kata sandi otomatis yang aman...'
                  }
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-200 dark:border-slate-800/80 rounded-xl focus:ring-2 focus:ring-teal-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none font-medium text-slate-900 dark:text-white font-mono text-[11px]"
                />
                {!editingOperator && (
                  <p className="text-[10px] text-slate-500 dark:text-white mt-1">
                    Jika dikosongkan, sistem akan otomatis membuat kata sandi acak yang aman dan menampilkannya setelah disimpan.
                  </p>
                )}
              </div>

              {/* Status */}
              <div>
                <label className="block font-bold text-slate-700 dark:text-white mb-1.5">Status Akses Akun</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, status: 'active' })}
                    className={`py-2 px-3 rounded-xl border flex items-center justify-center gap-2 transition-all cursor-pointer font-bold ${
                      formData.status === 'active'
                        ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-500 text-emerald-800 dark:text-emerald-300'
                        : 'bg-slate-50 dark:bg-[#0e1726] border-slate-200 dark:border-slate-800/80 text-slate-600 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>Aktif</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, status: 'inactive' })}
                    className={`py-2 px-3 rounded-xl border flex items-center justify-center gap-2 transition-all cursor-pointer font-bold ${
                      formData.status === 'inactive'
                        ? 'bg-rose-50 dark:bg-rose-500/10 border-rose-500 text-rose-800 dark:text-rose-300'
                        : 'bg-slate-50 dark:bg-[#0e1726] border-slate-200 dark:border-slate-800/80 text-slate-600 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <XCircle className="w-4 h-4 text-rose-600" />
                    <span>Ditangguhkan</span>
                  </button>
                </div>
              </div>
            </div>

              <div className="px-5 sm:px-6 py-3.5 bg-slate-50 dark:bg-[#0e1726] border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2 shrink-0 rounded-b-2xl">
                <button
                  type="button"
                  onClick={() => setIsAddEditModalOpen(false)}
                  className="px-4 py-2 bg-white dark:bg-[#111c2d] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800/80 text-slate-700 dark:text-white rounded-xl font-bold transition-colors cursor-pointer text-xs"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl font-bold transition-colors shadow-xs cursor-pointer text-xs"
                >
                  {editingOperator ? 'Simpan Perubahan' : 'Buat Akun Operator'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL: RESET PASSWORD ================= */}
      {resetModalOperator && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-[#111c2d] rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800/80 space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-start gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="p-2.5 bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 rounded-xl shrink-0 mt-0.5">
                <KeyRound className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white text-sm">
                  Reset Kata Sandi Operator
                </h3>
                <p className="text-xs text-slate-500 dark:text-white mt-0.5">
                  Atur ulang kata sandi akun <strong>{resetModalOperator.name}</strong> ({resetModalOperator.email})
                </p>
              </div>
            </div>

            <form onSubmit={handlePerformReset} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 dark:text-white mb-1">
                  Kata Sandi Baru (Opsional)
                </label>
                <input
                  type="text"
                  value={customNewPass}
                  onChange={(e) => setCustomNewPass(e.target.value)}
                  placeholder="Kosongkan untuk otomatis membuat kata sandi acak..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-200 dark:border-slate-800/80 rounded-xl focus:ring-2 focus:ring-amber-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none font-mono text-slate-900 dark:text-white"
                />
                <p className="text-[10px] text-slate-500 dark:text-white mt-1">
                  Jika dikosongkan, sistem membuat kata sandi acak 6 karakter.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    const res = storageService.resetSchoolOperatorPassword(
                      resetModalOperator.user_id,
                      undefined,
                      currentUser?.name || 'Admin Madrasah'
                    );
                    if (res.success && res.user && res.newPassword) {
                      setCredentialsModal({
                        operator: res.user,
                        password: res.newPassword,
                        isNew: false,
                      });
                      setResetModalOperator(null);
                      setCustomNewPass('');
                      if (onRefreshData) onRefreshData();
                    } else {
                      showAlert('Gagal Mereset Kata Sandi', res.message, 'error');
                    }
                  }}
                  className="w-full mt-2 py-2 px-3 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs text-xs"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>🔑 Reset Sandi Otomatis Sekarang (1-Klik)</span>
                </button>
              </div>

              <div className="p-3 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-xl text-amber-900 dark:text-amber-200 text-[11px] flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  Kata sandi lama operator akan langsung digantikan dengan kata sandi baru ini.
                </span>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetModalOperator(null)}
                  className="px-4 py-2 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-white rounded-xl font-bold cursor-pointer transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold cursor-pointer transition-colors shadow-xs"
                >
                  Reset Kata Sandi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL: CREDENTIALS SUCCESS DIALOG ================= */}
      {credentialsModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-[#111c2d] rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800/80 space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-center gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="p-2.5 bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 rounded-xl">
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white text-sm">
                  {credentialsModal.isNew
                    ? 'Akun Operator Berhasil Dibuat!'
                    : 'Kata Sandi Operator Berhasil Direset!'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-white">
                  Kirimkan informasi login ini kepada operator terkait.
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <div className="bg-slate-50 dark:bg-[#0e1726] border border-slate-200 dark:border-slate-800/80 rounded-xl p-3.5 space-y-2 text-xs">
                <div>
                  <span className="text-[10px] text-slate-400 dark:text-white font-bold uppercase tracking-wider block">
                    Nama Operator
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white">{credentialsModal.operator.name}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 dark:text-white font-bold uppercase tracking-wider block">
                    Madrasah Penugasan
                  </span>
                  <span className="font-semibold text-slate-800 dark:text-white">{school.school_name}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 dark:text-white font-bold uppercase tracking-wider block">
                    Email Login
                  </span>
                  <span className="font-mono text-teal-800 dark:text-teal-300 font-bold">{credentialsModal.operator.email}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 dark:text-white font-bold uppercase tracking-wider block">
                    Kata Sandi
                  </span>
                  <div className="flex items-center justify-between bg-white dark:bg-[#111c2d] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800/80 mt-0.5">
                    <span className="font-mono font-black text-emerald-700 dark:text-emerald-400 text-sm tracking-wider">
                      {credentialsModal.password || '(Tidak Diubah)'}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyCredentials(credentialsModal.password || '')}
                      className="text-slate-400 dark:text-white hover:text-slate-700 dark:hover:text-white p-1 cursor-pointer"
                      title="Salin kata sandi saja"
                    >
                      {copiedKey ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              {/* WhatsApp format share text */}
              {(() => {
                const messageText = `*AKUN OPERATOR PPDB MADRASAH*\nMadrasah: ${school.school_name}\nNama: ${credentialsModal.operator.name}\nEmail: ${credentialsModal.operator.email}\nKata Sandi: ${credentialsModal.password || '-'}\n\nSilakan masuk melalui portal PPDB pada tab *Admin & Operator* untuk memulai verifikasi dan seleksi calon siswa.`;

                return (
                  <button
                    type="button"
                    onClick={() => handleCopyCredentials(messageText)}
                    className="w-full py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-xs"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>{copiedKey ? 'Tersalin ke Clipboard!' : 'Salin Format Pesan WhatsApp / SMS'}</span>
                  </button>
                );
              })()}
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-end">
              <button
                type="button"
                onClick={() => setCredentialsModal(null)}
                className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold cursor-pointer transition-colors"
              >
                Selesai
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
