import React, { useState, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Bell,
  Plus,
  Trash2,
  CheckCircle2,
  User,
  Calendar,
  Edit3,
  FileText,
  Sparkles,
  Send,
  X,
  Search,
  Building2,
  AlertTriangle,
  Check,
  Copy,
  ListOrdered,
  List,
  Info,
  Globe,
  GraduationCap,
} from 'lucide-react';
import { Announcement } from '../../types/sipma';
import { storageService } from '../../services/storageService';

interface Props {
  announcements: Announcement[];
  canManage: boolean;
  currentUserEmail?: string;
  currentUserName?: string;
  onAddAnnouncement: (announcement: Announcement) => void;
  onDeleteAnnouncement?: (id: string) => void;
}

export const AnnouncementsView: React.FC<Props> = ({
  announcements,
  canManage,
  currentUserEmail,
  currentUserName,
  onAddAnnouncement,
  onDeleteAnnouncement,
}) => {
  // Modal Popup state
  const [showModal, setShowModal] = useState<boolean>(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Form states
  const [title, setTitle] = useState<string>('');
  const [content, setContent] = useState<string>('');
  const [targetRole, setTargetRole] = useState<'all' | 'calon_murid' | 'admin_sekolah' | 'operator_sekolah'>('all');
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>('all');
  const [isPublished, setIsPublished] = useState<boolean>(true);

  // Search & Filter state for list
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterRole, setFilterRole] = useState<string>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Schools list for optional targeting
  const allSchools = useMemo(() => {
    try {
      return storageService.getSchools() || [];
    } catch {
      return [];
    }
  }, []);

  // Quick Templates
  const handleApplyTemplate = (type: 'jadwal' | 'berkas' | 'kelulusan' | 'info') => {
    if (content.trim().length > 0) {
      const confirmReplace = window.confirm(
        'Formulir sudah berisi teks. Apakah Anda ingin mengganti isi dengan template ini?'
      );
      if (!confirmReplace) return;
    }

    if (type === 'jadwal') {
      setTitle("Jadwal Pelaksanaan Tes BTQ & Verifikasi Berkas PPDB 2026/2027");
      setTargetRole('all');
      setContent(
`JADWAL PELAKSANAAN TES BACA TULIS AL-QUR'AN (BTQ) & VERIFIKASI BERKAS

Diberitahukan kepada seluruh calon murid dan orang tua/wali pendaftar PPDB:

1. WAKTU PELAKSANAAN:
   • Hari / Tanggal : Senin - Rabu, 11 - 13 Mei 2026
   • Pukul          : 08.00 - 14.00 WIB
   • Lokasi         : Aula Madrasah Pilihan Pendaftaran

2. KELENGKAPAN WAJIB YANG HARUS DIBAWA:
   • Lembar Bukti Pendaftaran Resmi (diunduh dari sistem)
   • Kartu Keluarga (KK) Asli & Fotokopi 1 Lembar
   • Akta Kelahiran Asli & Fotokopi 1 Lembar
   • Surat Permohonan Dispensasi (khusus pendaftar Jalur Afirmasi Luar Zonasi)

3. TATA TERTIB PESERTA:
   • Calon murid hadir didampingi 1 orang tua/wali murid
   • Mengenakan seragam sekolah asal atau pakaian muslim/muslimah rapi dan sopan
   • Hadir 15 menit sebelum nomor urut verifikasi dipanggil

Demikian pengumuman resmi ini kami sampaikan untuk dipedomani. Terima kasih.`
      );
    } else if (type === 'berkas') {
      setTitle("Pemberitahuan Kelengkapan & Perbaikan Dokumen Pendaftaran");
      setTargetRole('calon_murid');
      setContent(
`PEMBERITAHUAN VERIFIKASI KELENGKAPAN BERKAS PERSYARATAN

Berdasarkan hasil verifikasi tahap awal panitia PPDB:

1. STATUS PERBAIKAN BERKAS:
   Bagi calon murid yang status pendaftarannya tercatat "Perlu Perbaikan", mohon segera memperbarui berkas yang diminta melalui menu Akun Calon Murid sebelum batas waktu verifikasi berakhir.

2. KETENTUAN UNGGAH BERKAS:
   • Foto atau pindaian dokumen harus terbaca jelas, tidak buram, dan tidak terpotong.
   • Pastikan NIK pada KK sesuai dengan data yang diinput pada formulir pendaftaran.
   • Untuk Surat Dispensasi, pastikan telah dibubuhi Materai Rp 10.000 dan ditandatangani.

Silakan pantau berkala menu status pendaftaran pada portal SIPMA secara mandiri.`
      );
    } else if (type === 'kelulusan') {
      setTitle("Pengumuman Kelulusan & Informasi Daftar Ulang Calon Murid Baru");
      setTargetRole('all');
      setContent(
`PENGUMUMAN RESMI HASIL SELEKSI PPDB MADRASAH TAHUN AJARAN 2026/2027

Alhamdulillah, proses seleksi penerimaan murid baru telah selesai diverifikasi oleh panitia PPDB madrasah.

1. CEK HASIL KELULUSAN:
   Calon murid dapat melihat pengumuman kelulusan melalui menu "Status Pendaftaran" pada akun pendaftar masing-masing.

2. TAHAP DAFTAR ULANG:
   Bagi calon murid yang dinyatakan LULUS:
   • Pelaksanaan Daftar Ulang : 18 - 22 Mei 2026
   • Waktu Layanan             : 08.30 - 13.00 WIB
   • Tempat                    : Sekretariat Panitia PPDB Madrasah Tujuan

3. BERKAS DAFTAR ULANG:
   • Cetak Surat Keterangan Diterima resmi (diunduh dari dashboard)
   • Lembar Bukti Pendaftaran Asli
   • Pas foto ukuran 3x4 (2 lembar) berlatar belakang merah/biru

Catatan: Calon murid yang tidak melakukan daftar ulang hingga batas waktu yang ditentukan dianggap mengundurkan diri.`
      );
    } else {
      setTitle("Pemberitahuan Penting Pelaksanaan PPDB Madrasah");
      setTargetRole('all');
      setContent(
`PEMBERITAHUAN RESMI PANITIA PPDB MADRASAH

Kepada Seluruh Calon Murid, Orang Tua/Wali, dan Panitia Madrasah:

Sehubungan dengan proses Penerimaan Peserta Didik Baru (PPDB), disampaikan hal-hal sebagai berikut:

1. Sistem pendaftaran beroperasi secara online 24 jam selama periode pendaftaran dibuka.
2. Setiap calon murid hanya dapat mendaftar pada 1 madrasah pilihan utama.
3. Seluruh proses seleksi dan verifikasi berkas dilaksanakan secara objektif, transparan, dan akuntabel tanpa dipungut biaya apapun.
4. Apabila membutuhkan bantuan teknis, silakan hubungi saluran informasi resmi madrasah pada jam kerja.

Terima kasih atas kerja sama dan partisipasi seluruh masyarakat.`
      );
    }

    if (textareaRef.current) {
      textareaRef.current.focus();
    }
  };

  // Insert helper text into textarea
  const handleInsertHelper = (snippet: string) => {
    if (!textareaRef.current) {
      setContent((prev) => prev + '\n' + snippet);
      return;
    }
    const start = textareaRef.current.selectionStart;
    const end = textareaRef.current.selectionEnd;
    const current = content;
    const before = current.substring(0, start);
    const after = current.substring(end);
    const newContent = before + snippet + after;
    setContent(newContent);

    setTimeout(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.selectionStart = textareaRef.current.selectionEnd = start + snippet.length;
      }
    }, 50);
  };

  // Open Popup for Creating New Announcement
  const handleStartCreate = () => {
    setEditingId(null);
    setTitle('');
    setContent('');
    setTargetRole('all');
    setSelectedSchoolId('all');
    setIsPublished(true);
    setShowModal(true);
  };

  // Open Popup for Editing Existing Announcement
  const handleStartEdit = (anc: Announcement) => {
    setEditingId(anc.announcement_id);
    setTitle(anc.title);
    setContent(anc.content);
    setTargetRole(anc.target_role || 'all');
    setSelectedSchoolId(anc.school_id || 'all');
    setIsPublished(anc.is_published ?? true);
    setShowModal(true);
  };

  const handleCloseModal = () => {
    setShowModal(false);
    setEditingId(null);
  };

  // Handle Form Submit
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;

    const targetAnc: Announcement = {
      announcement_id: editingId || `ANC-${Date.now()}`,
      title: title.trim(),
      content: content.trim(),
      date: new Date().toISOString().split('T')[0],
      author_name: currentUserName || 'Administrator Panitia',
      target_role: targetRole,
      school_id: selectedSchoolId === 'all' ? undefined : selectedSchoolId,
      is_published: isPublished,
    };

    onAddAnnouncement(targetAnc);
    handleCloseModal();
  };

  // Copy announcement content to clipboard
  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Filtered announcements
  const filteredAnnouncements = useMemo(() => {
    return announcements.filter((anc) => {
      if (filterRole !== 'all' && anc.target_role !== filterRole) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesTitle = anc.title.toLowerCase().includes(q);
        const matchesContent = anc.content.toLowerCase().includes(q);
        const matchesAuthor = anc.author_name?.toLowerCase().includes(q);
        return matchesTitle || matchesContent || matchesAuthor;
      }
      return true;
    });
  }, [announcements, filterRole, searchQuery]);

  // Statistics for filters
  const stats = useMemo(() => {
    const total = announcements.length;
    const forStudents = announcements.filter((a) => a.target_role === 'calon_murid').length;
    const forSchools = announcements.filter((a) => a.target_role === 'admin_sekolah' || a.target_role === 'operator_sekolah').length;
    return { total, forStudents, forSchools };
  }, [announcements]);

  return (
    <div className="space-y-4" id="sipma-announcements">
      {/* ================= CLEAN SINGLE-ROW TOOLBAR (PC & HP) ================= */}
      <div className="bg-white dark:bg-[#111c2d] p-2.5 sm:p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800/80 shadow-xs flex flex-row items-center gap-2 sm:gap-3">
        {/* 1. Search Box (Flexible width) */}
        <div className="relative flex-1 min-w-0">
          <Search className="w-3.5 h-3.5 text-slate-400 dark:text-white absolute left-2.5 sm:left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari pengumuman..."
            className="w-full pl-8 sm:pl-9 pr-2.5 sm:pr-3 py-1.5 sm:py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-200 dark:border-slate-800/80 rounded-xl text-xs font-semibold text-slate-800 dark:text-white placeholder:text-slate-400 dark:placeholder:text-white/70 focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none transition-all truncate"
          />
        </div>

        {/* 2. Compact Single Category Filter Dropdown */}
        <div className="shrink-0 w-28 sm:w-40">
          <select
            value={filterRole}
            onChange={(e) => setFilterRole(e.target.value)}
            className="w-full px-2 sm:px-2.5 py-1.5 sm:py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-200 dark:border-slate-800/80 rounded-xl text-xs font-semibold text-slate-700 dark:text-white focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none cursor-pointer truncate"
            title="Pilih Kategori Sasaran"
          >
            <option value="all">Semua Kategori</option>
            <option value="calon_murid">Calon Murid</option>
            <option value="admin_sekolah">Panitia Madrasah</option>
          </select>
        </div>

        {/* 3. Icon-only Plus Button (Tanpa Teks) */}
        {canManage && (
          <button
            type="button"
            onClick={handleStartCreate}
            className="shrink-0 w-8.5 h-8.5 sm:w-9 sm:h-9 inline-flex items-center justify-center bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white rounded-xl shadow-2xs hover:shadow-sm transition-all cursor-pointer"
            title="Tambah Pengumuman Baru"
            aria-label="Tambah Pengumuman Baru"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
          </button>
        )}
      </div>

      {/* ================= ANNOUNCEMENTS LIST ================= */}
      <div className="grid grid-cols-1 gap-4">
        {filteredAnnouncements.length === 0 ? (
          <div className="bg-white dark:bg-[#111c2d] p-12 text-center rounded-3xl border border-slate-200 dark:border-slate-800/80 text-slate-400 dark:text-white space-y-3">
            <div className="w-14 h-14 mx-auto rounded-full bg-slate-100 dark:bg-slate-800/80 text-slate-400 dark:text-white flex items-center justify-center">
              <Bell className="w-6 h-6" />
            </div>
            <div className="font-bold text-slate-700 dark:text-white text-base">
              {searchQuery ? 'Tidak ada pengumuman yang sesuai kata kunci pencarian' : 'Belum ada pengumuman yang diterbitkan'}
            </div>
            <p className="text-xs text-slate-500 dark:text-white max-w-md mx-auto">
              {canManage
                ? 'Klik tombol "Tambah Pengumuman" di atas untuk menerbitkan pengumuman resmi bagi calon murid dan panitia madrasah.'
                : 'Pengumuman resmi dari panitia PPDB akan muncul di halaman ini saat telah dipublikasikan.'}
            </p>
            {canManage && (
              <button
                type="button"
                onClick={handleStartCreate}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer mt-2"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Pengumuman Sekarang</span>
              </button>
            )}
          </div>
        ) : (
          filteredAnnouncements.map((anc) => {
            const isTargetSpecificSchool = anc.school_id && anc.school_id !== 'all';
            const schObj = isTargetSpecificSchool ? allSchools.find((s) => s.school_id === anc.school_id) : null;

            return (
              <div
                key={anc.announcement_id}
                className="bg-white dark:bg-[#111c2d] p-6 sm:p-7 rounded-3xl border border-slate-200 dark:border-slate-800/80 shadow-sm space-y-4 hover:border-emerald-300 transition-all group"
              >
                {/* Header row */}
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
                  <div className="flex items-start sm:items-center gap-3.5">
                    <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white flex items-center justify-center font-bold shadow-xs shrink-0">
                      <Bell className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-extrabold text-slate-900 dark:text-white text-base sm:text-lg group-hover:text-emerald-950 transition-colors">
                        {anc.title}
                      </h3>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-white font-medium mt-1">
                        <span className="font-bold text-slate-700 dark:text-white flex items-center gap-1">
                          <User className="w-3.5 h-3.5 text-emerald-600" />
                          {anc.author_name || 'Panitia PPDB'}
                        </span>
                        <span>•</span>
                        <span className="font-mono flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-slate-400 dark:text-white" />
                          {anc.date}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Badges & Actions */}
                  <div className="flex flex-wrap items-center gap-2 self-end sm:self-auto">
                    <span className="text-[11px] font-bold px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 uppercase flex items-center gap-1">
                      <Globe className="w-3 h-3 text-emerald-600" />
                      Target: {anc.target_role.replace('_', ' ')}
                    </span>

                    {schObj && (
                      <span className="text-[11px] font-bold px-3 py-1 rounded-full bg-blue-50 dark:bg-blue-500/10 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30 flex items-center gap-1">
                        <Building2 className="w-3 h-3 text-blue-600" />
                        {schObj.school_name}
                      </span>
                    )}

                    {/* Copy Content Button */}
                    <button
                      type="button"
                      onClick={() => handleCopy(anc.announcement_id, `${anc.title}\n\n${anc.content}`)}
                      className="p-2 text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-500/15 rounded-xl transition-colors cursor-pointer"
                      title="Salin Isi Pengumuman"
                    >
                      {copiedId === anc.announcement_id ? (
                        <Check className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>

                    {/* Manage Buttons */}
                    {canManage && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleStartEdit(anc)}
                          className="p-2 text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-500/15 rounded-xl transition-colors cursor-pointer"
                          title="Edit Pengumuman"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>

                        {onDeleteAnnouncement && (
                          <button
                            type="button"
                            onClick={() => setDeleteConfirmId(anc.announcement_id)}
                            className="p-2 text-slate-400 dark:text-white hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 rounded-xl transition-colors cursor-pointer"
                            title="Hapus Pengumuman"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {/* Content body */}
                <div className="text-sm text-slate-700 dark:text-white leading-relaxed whitespace-pre-line bg-slate-50/70 dark:bg-[#0e1726]/70 p-4 sm:p-5 rounded-2xl border border-slate-100 dark:border-slate-800 font-sans">
                  {anc.content}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* ================= SPACIOUS POPUP MODAL (FORM PENGISIAN PENGUMUMAN) ================= */}
      {showModal && canManage && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[9999] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
          <div className="bg-white dark:bg-[#111c2d] rounded-3xl max-w-3xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 dark:border-slate-800/80 overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150 relative z-10">
            {/* Modal Header */}
            <div className="px-6 py-4.5 bg-slate-50 dark:bg-[#0e1726] border-b border-slate-200 dark:border-slate-800/80 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center font-bold">
                  <Bell className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base sm:text-lg text-slate-900 dark:text-white">
                    {editingId ? 'Edit Pengumuman' : 'Tambah Pengumuman Baru'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-white">
                    Lengkapi formulir di bawah ini untuk menerbitkan pengumuman resmi PPDB.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleCloseModal}
                className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
                title="Tutup Modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body - Spacious Form Fields */}
            <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 sm:p-8 space-y-6">
              {/* Quick Template Picker Bar */}
              <div className="bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200/80 dark:border-emerald-500/30 rounded-2xl p-3.5 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-950 dark:text-emerald-200">
                  <Sparkles className="w-4 h-4 text-emerald-600" />
                  <span>Pilih Format Siap Pakai (Template Cepat):</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleApplyTemplate('jadwal')}
                    className="px-3 py-1.5 bg-white dark:bg-[#111c2d] hover:bg-emerald-100/80 text-emerald-900 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-500/30 rounded-xl text-xs font-bold shadow-2xs transition-colors cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Calendar className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                    <span>Jadwal Tes & Verifikasi</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleApplyTemplate('berkas')}
                    className="px-3 py-1.5 bg-white dark:bg-[#111c2d] hover:bg-emerald-100/80 text-emerald-900 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-500/30 rounded-xl text-xs font-bold shadow-2xs transition-colors cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <FileText className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                    <span>Perbaikan Berkas</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleApplyTemplate('kelulusan')}
                    className="px-3 py-1.5 bg-white dark:bg-[#111c2d] hover:bg-emerald-100/80 text-emerald-900 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-500/30 rounded-xl text-xs font-bold shadow-2xs transition-colors cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <GraduationCap className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                    <span>Pengumuman Kelulusan</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleApplyTemplate('info')}
                    className="px-3 py-1.5 bg-white dark:bg-[#111c2d] hover:bg-emerald-100/80 text-emerald-900 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-500/30 rounded-xl text-xs font-bold shadow-2xs transition-colors cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Info className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                    <span>Informasi Umum</span>
                  </button>
                </div>
              </div>

              {/* 1. Judul Pengumuman */}
              <div className="space-y-1.5">
                <label className="block text-sm font-bold text-slate-900 dark:text-white">
                  Judul Pengumuman <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: Jadwal Pelaksanaan Tes BTQ & Verifikasi Berkas PPDB 2026/2027"
                  className="w-full px-4 py-3 bg-slate-50 dark:bg-[#0e1726] focus:bg-white dark:focus:bg-[#0e1726] border-2 border-slate-200 dark:border-slate-800/80 focus:border-emerald-500 rounded-2xl text-sm sm:text-base font-bold text-slate-900 dark:text-white outline-none transition-all placeholder:text-slate-400 dark:placeholder:text-white/70 placeholder:font-normal"
                  required
                />
              </div>

              {/* 2. Sasaran Penerima */}
              <div className="space-y-2">
                <label className="block text-sm font-bold text-slate-900 dark:text-white">
                  Sasaran Penerima Pengumuman <span className="text-rose-500">*</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <button
                    type="button"
                    onClick={() => setTargetRole('all')}
                    className={`p-3.5 rounded-2xl border-2 text-left transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                      targetRole === 'all'
                        ? 'border-emerald-600 bg-emerald-50/80 dark:bg-emerald-500/10 ring-2 ring-emerald-500/20'
                        : 'border-slate-200 dark:border-slate-800/80 bg-slate-50 dark:bg-[#0e1726] hover:bg-white dark:hover:bg-[#162338]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className={`p-2 rounded-xl ${targetRole === 'all' ? 'bg-emerald-600 text-white' : 'bg-slate-200 dark:bg-slate-700/80 text-slate-600 dark:text-white'}`}>
                        <Globe className="w-4 h-4" />
                      </div>
                      {targetRole === 'all' && <CheckCircle2 className="w-5 h-5 text-emerald-600" />}
                    </div>
                    <div>
                      <div className="font-bold text-xs text-slate-900 dark:text-white">Semua Pengguna</div>
                      <div className="text-[10px] text-slate-500 dark:text-white leading-tight mt-0.5">
                        Landing Page, Calon Murid, & Panitia
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTargetRole('calon_murid')}
                    className={`p-3.5 rounded-2xl border-2 text-left transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                      targetRole === 'calon_murid'
                        ? 'border-emerald-600 bg-emerald-50/80 dark:bg-emerald-500/10 ring-2 ring-emerald-500/20'
                        : 'border-slate-200 dark:border-slate-800/80 bg-slate-50 dark:bg-[#0e1726] hover:bg-white dark:hover:bg-[#162338]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className={`p-2 rounded-xl ${targetRole === 'calon_murid' ? 'bg-emerald-600 text-white' : 'bg-slate-200 dark:bg-slate-700/80 text-slate-600 dark:text-white'}`}>
                        <GraduationCap className="w-4 h-4" />
                      </div>
                      {targetRole === 'calon_murid' && <CheckCircle2 className="w-5 h-5 text-emerald-600" />}
                    </div>
                    <div>
                      <div className="font-bold text-xs text-slate-900 dark:text-white">Calon Murid & Wali</div>
                      <div className="text-[10px] text-slate-500 dark:text-white leading-tight mt-0.5">
                        Khusus pendaftar login di portal siswa
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTargetRole('admin_sekolah')}
                    className={`p-3.5 rounded-2xl border-2 text-left transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                      targetRole === 'admin_sekolah'
                        ? 'border-emerald-600 bg-emerald-50/80 dark:bg-emerald-500/10 ring-2 ring-emerald-500/20'
                        : 'border-slate-200 dark:border-slate-800/80 bg-slate-50 dark:bg-[#0e1726] hover:bg-white dark:hover:bg-[#162338]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className={`p-2 rounded-xl ${targetRole === 'admin_sekolah' ? 'bg-emerald-600 text-white' : 'bg-slate-200 dark:bg-slate-700/80 text-slate-600 dark:text-white'}`}>
                        <Building2 className="w-4 h-4" />
                      </div>
                      {targetRole === 'admin_sekolah' && <CheckCircle2 className="w-5 h-5 text-emerald-600" />}
                    </div>
                    <div>
                      <div className="font-bold text-xs text-slate-900 dark:text-white">Panitia Madrasah</div>
                      <div className="text-[10px] text-slate-500 dark:text-white leading-tight mt-0.5">
                        Khusus panitia verifikator madrasah
                      </div>
                    </div>
                  </button>
                </div>
              </div>

              {/* 3. Target Madrasah Spesifik (Opsional) */}
              {allSchools.length > 0 && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700 dark:text-white">
                    Tujuan Madrasah Spesifik (Opsional)
                  </label>
                  <select
                    value={selectedSchoolId}
                    onChange={(e) => setSelectedSchoolId(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726]"
                  >
                    <option value="all">Semua Madrasah (Umum untuk Seluruh Satuan Pendidikan)</option>
                    {allSchools.map((sch) => (
                      <option key={sch.school_id} value={sch.school_id}>
                        {sch.school_name} ({sch.level}) - NSM: {sch.nsm || '-'}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* 4. Isi Pesan Pengumuman */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-sm font-bold text-slate-900 dark:text-white">
                    Isi Pesan Pengumuman Lengkap <span className="text-rose-500">*</span>
                  </label>

                  {/* Format helper buttons */}
                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleInsertHelper('• ')}
                      className="p-1.5 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg text-slate-700 dark:text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      title="Sisipkan Poin / Bullet"
                    >
                      <List className="w-3.5 h-3.5" />
                      <span className="text-[10px]">Bullet</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleInsertHelper('1. ')}
                      className="p-1.5 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg text-slate-700 dark:text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      title="Sisipkan Nomor Urut"
                    >
                      <ListOrdered className="w-3.5 h-3.5" />
                      <span className="text-[10px]">Nomor</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleInsertHelper('----------------------------------------\n')}
                      className="p-1.5 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg text-slate-700 dark:text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      title="Sisipkan Garis Pembatas"
                    >
                      <span className="text-[10px] font-mono">⎯⎯ Garis</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleInsertHelper('⚠️ CATATAN PENTING: ')}
                      className="p-1.5 bg-amber-50 dark:bg-amber-500/10 hover:bg-amber-100 dark:hover:bg-amber-500/25 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-500/30 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      title="Sisipkan Peringatan Penting"
                    >
                      <AlertTriangle className="w-3 h-3 text-amber-700 dark:text-amber-400" />
                      <span className="text-[10px]">Peringatan</span>
                    </button>
                  </div>
                </div>

                {/* Spacious Textarea */}
                <textarea
                  ref={textareaRef}
                  rows={10}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Tuliskan detail pengumuman secara terperinci, jadwal, tata tertib, atau informasi penting lainnya..."
                  className="w-full px-4 py-3.5 bg-slate-50 dark:bg-[#0e1726] focus:bg-white dark:focus:bg-[#0e1726] border-2 border-slate-200 dark:border-slate-800/80 focus:border-emerald-500 rounded-2xl text-sm sm:text-base font-normal text-slate-900 dark:text-white outline-none transition-all leading-relaxed placeholder:text-slate-400 dark:placeholder:text-white/70 font-sans min-h-[220px] sm:min-h-[260px]"
                  required
                />

                {/* Word & Char counter */}
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-white px-1 pt-1">
                  <div className="flex items-center gap-3">
                    <span>{content.trim() ? content.trim().split(/\s+/).length : 0} Kata</span>
                    <span>•</span>
                    <span>{content.length} Karakter</span>
                    <span>•</span>
                    <span>{content.split('\n').length} Baris</span>
                  </div>
                </div>
              </div>

              {/* 5. Status Publikasi Toggle */}
              <div className="pt-2">
                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={isPublished}
                    onChange={(e) => setIsPublished(e.target.checked)}
                    className="w-4 h-4 text-emerald-600 rounded-md border-slate-300 dark:border-slate-700 focus:ring-emerald-500 cursor-pointer"
                  />
                  <span className="text-xs font-bold text-slate-800 dark:text-white">
                    Publikasikan Langsung ke Portal (Status Aktif)
                  </span>
                </label>
              </div>

              {/* Modal Footer Actions */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800/80 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="px-5 py-2.5 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-white font-bold text-xs rounded-xl transition-colors cursor-pointer"
                >
                  Batal
                </button>

                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-2 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs sm:text-sm rounded-xl shadow-md shadow-emerald-700/20 transition-all cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>{editingId ? 'Simpan Pembaruan' : 'Terbitkan Pengumuman'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* ================= DELETE CONFIRMATION MODAL ================= */}
      {deleteConfirmId && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[9999] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#111c2d] rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800/80 space-y-4 animate-in fade-in relative z-10">
            <div className="w-12 h-12 rounded-2xl bg-rose-100 dark:bg-rose-500/15 text-rose-600 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>

            <div className="text-center space-y-1">
              <h3 className="font-extrabold text-base text-slate-900 dark:text-white">
                Hapus Pengumuman Ini?
              </h3>
              <p className="text-xs text-slate-500 dark:text-white leading-relaxed">
                Pengumuman yang dihapus tidak akan lagi tampil di dashboard siswa, madrasah, dan portal resmi.
              </p>
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmId(null)}
                className="flex-1 py-2.5 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-white font-bold text-xs rounded-xl transition-colors cursor-pointer"
              >
                Batal
              </button>

              <button
                type="button"
                onClick={() => {
                  if (onDeleteAnnouncement && deleteConfirmId) {
                    onDeleteAnnouncement(deleteConfirmId);
                    setDeleteConfirmId(null);
                  }
                }}
                className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl shadow-xs transition-colors cursor-pointer"
              >
                Ya, Hapus Sekarang
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
