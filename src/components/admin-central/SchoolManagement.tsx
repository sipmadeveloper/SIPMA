import React, { useState } from 'react';
import { Plus, Edit, Check, X, MapPin, Search, School as SchoolIcon, Trash2, AlertTriangle, Users, FileText, ShieldAlert, Upload, Image as ImageIcon, Loader2, Navigation } from 'lucide-react';
import { School } from '../../types/sipma';
import { normalizeImageUrl, handleImageError, compressAndResizeImage } from '../../utils/imageUrl';
import { normalizeIndonesianPhone, formatPhoneOnChange } from '../../utils/phone';
import { reverseGeocodeDetailed } from '../../utils/geo';
import { storageService } from '../../services/storageService';
import { useFeedback } from '../../context/FeedbackContext';

interface Props {
  schools: School[];
  onSaveSchool: (school: School) => void;
  onDeleteSchool?: (schoolId: string) => void;
}

export const SchoolManagement: React.FC<Props> = ({ schools, onSaveSchool, onDeleteSchool }) => {
  const { showToast, showLoading, hideLoading } = useFeedback();
  const [editingSchool, setEditingSchool] = useState<School | null>(null);
  const [isNew, setIsNew] = useState<boolean>(false);
  const [search, setSearch] = useState<string>('');
  const [schoolToDelete, setSchoolToDelete] = useState<School | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState<string>('');
  const [isUploadingLogo, setIsUploadingLogo] = useState<boolean>(false);
  const [isLocatingSchool, setIsLocatingSchool] = useState<boolean>(false);

  const handleDetectCurrentLocationForModal = () => {
    if (!editingSchool) return;
    if (!navigator.geolocation) {
      showToast('Browser Anda tidak mendukung deteksi geolokasi GPS.', 'warning');
      return;
    }
    setIsLocatingSchool(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const details = await reverseGeocodeDetailed(lat, lng);
        const fullAddrParts = [
          details.streetAddress,
          details.village,
          details.district,
          details.city,
          details.province,
        ].filter(Boolean);
        setEditingSchool((prev) =>
          prev
            ? {
                ...prev,
                latitude: lat,
                longitude: lng,
                address:
                  fullAddrParts.length > 0
                    ? fullAddrParts.join(', ')
                    : details.displayName || prev.address,
                village: details.village || prev.village || '',
                district: details.district || prev.district || '',
                city: details.city || prev.city || '',
                province: details.province || prev.province || '',
              }
            : null
        );
        setIsLocatingSchool(false);
        showToast(
          details.streetAddress || details.city
            ? `Lokasi & alamat otomatis terdeteksi: ${details.streetAddress || details.displayName}`
            : 'Koordinat lokasi GPS berhasil diambil!',
          'success'
        );
      },
      () => {
        setIsLocatingSchool(false);
        showToast('Gagal mengambil GPS perangkat. Pastikan izin lokasi browser aktif.', 'error');
      },
      { enableHighAccuracy: true, timeout: 12000 }
    );
  };

  const handleUploadLogo = async (file: File) => {
    if (!file || !editingSchool) return;
    setIsUploadingLogo(true);
    showLoading('Mengunggah logo madrasah ke Google Drive...', 'Sistem sedang mengompresi dan menyimpan logo madrasah ke cloud storage...', 'upload');
    try {
      const compressed = await compressAndResizeImage(file, 800, 800, 0.88);
      const res = await storageService.uploadSchoolLogo(
        editingSchool.school_id,
        editingSchool.school_name || 'Madrasah',
        compressed.base64,
        compressed.fileName
      );
      hideLoading();
      setIsUploadingLogo(false);
      if (res.success && res.logo_url) {
        setEditingSchool((prev) => (prev ? { ...prev, logo_url: res.logo_url } : null));
        showToast('Logo madrasah berhasil diunggah ke Google Drive & Cloud Database!', 'success');
      } else {
        // Fallback to compressed base64 if offline/unconfigured
        setEditingSchool((prev) => (prev ? { ...prev, logo_url: compressed.base64 } : null));
        showToast('Logo disimpan sementara & akan disinkronkan ke Drive.', 'info');
      }
    } catch (err: any) {
      hideLoading();
      setIsUploadingLogo(false);
      showToast('Gagal memproses gambar logo: ' + (err?.message || 'Format tidak didukung'), 'error');
    }
  };

  const filteredSchools = schools.filter((s) => {
    const q = search ? search.toLowerCase().trim() : '';
    if (!q) return true;
    return (
      (s.school_name?.toLowerCase() || '').includes(q) ||
      (s.nsm || '').includes(q) ||
      (s.npsn || '').includes(q) ||
      (s.address?.toLowerCase() || '').includes(q)
    );
  });

  const handleAddNew = () => {
    const newSchool: School = {
      school_id: `SCH-NEW-${Date.now()}`,
      school_name: '',
      school_code: '',
      nsm: '',
      npsn: '',
      level: 'MA',
      address: '',
      latitude: -6.2,
      longitude: 106.8,
      zoning_radius_km: 5.0,
      quota_zonasi: 100,
      quota_afirmasi: 50,
      quota_prestasi: 40,
      quota_mutasi: 20,
      status: 'active',
      principal_name: '',
      contact_phone: '',
      contact_email: '',
    };
    setEditingSchool(newSchool);
    setIsNew(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSchool) return;
    const cleanPhone = normalizeIndonesianPhone(editingSchool.contact_phone);
    onSaveSchool({ ...editingSchool, contact_phone: cleanPhone });
    setEditingSchool(null);
    setIsNew(false);
  };

  const handleOpenDelete = (s: School) => {
    setSchoolToDelete(s);
    setDeleteConfirmText('');
  };

  const handleConfirmDelete = () => {
    if (!schoolToDelete || !onDeleteSchool) return;
    onDeleteSchool(schoolToDelete.school_id);
    setSchoolToDelete(null);
    setDeleteConfirmText('');
  };

  const cascadeStats = schoolToDelete ? storageService.getSchoolCascadeStats(schoolToDelete.school_id) : null;

  return (
    <div className="space-y-4" id="sipma-school-management">
      {/* Search Bar & Action Button (Sejajar dengan kolom pencarian) */}
      <div className="bg-white dark:bg-[#111c2d] p-2.5 sm:p-3 rounded-xl border border-slate-200 dark:border-slate-800/80 shadow-2xs flex items-center justify-between gap-2">
        <div className="w-full sm:w-80 relative">
          <Search className="w-3.5 h-3.5 text-slate-400 dark:text-white absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama madrasah, NSM, NPSN..."
            className="w-full pl-8 pr-7 h-8.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-200 dark:border-slate-800/80 rounded-lg text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-white/70 focus:bg-white dark:focus:bg-[#0e1726] focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-white hover:text-slate-600 dark:hover:text-white text-xs font-bold cursor-pointer"
            >
              ✕
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={handleAddNew}
          className="inline-flex items-center justify-center w-8.5 h-8.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-all shadow-xs cursor-pointer shrink-0 active:scale-95"
          title="Tambah Madrasah Baru"
          aria-label="Tambah Madrasah Baru"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>

      {/* Schools Table */}
      <div className="bg-white dark:bg-[#111c2d] rounded-2xl border border-slate-200 dark:border-slate-800/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-[#0e1726] border-b border-slate-200 dark:border-slate-800/80 text-slate-600 dark:text-white font-bold uppercase tracking-wider">
                <th className="py-3.5 px-4">Nama Madrasah</th>
                <th className="py-3.5 px-4">Kode Unik</th>
                <th className="py-3.5 px-4">Jenjang</th>
                <th className="py-3.5 px-4">NSM / NPSN</th>
                <th className="py-3.5 px-4">Radius Zonasi</th>
                <th className="py-3.5 px-4">Kuota (Zon/Afir/Pres/Mut)</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4 text-center whitespace-nowrap min-w-[130px]">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredSchools.map((s) => (
                <tr key={s.school_id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors">
                  <td className="py-3.5 px-4">
                    <div className="flex items-center gap-3">
                      {s.logo_url ? (
                        <img
                          src={normalizeImageUrl(s.logo_url)}
                          alt={s.school_name}
                          className="w-9 h-9 object-contain rounded-lg border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#111c2d] p-0.5 shrink-0"
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            (e.target as HTMLElement).style.display = 'none';
                          }}
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-lg bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 flex items-center justify-center font-bold text-xs shrink-0">
                          {s.level || 'M'}
                        </div>
                      )}
                      <div>
                        <div className="font-bold text-slate-900 dark:text-white">{s.school_name}</div>
                        <div className="text-[11px] text-slate-500 dark:text-white line-clamp-1">{s.address}</div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3.5 px-4">
                    <span className="font-mono font-bold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-500/30">
                      {s.school_code || s.school_id.replace(/^SCH-/, '')}
                    </span>
                  </td>
                  <td className="py-3.5 px-4">
                    <span className="px-2 py-0.5 rounded font-bold bg-slate-100 dark:bg-slate-800/80 text-slate-800 dark:text-white">
                      {s.level}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 font-mono text-slate-700 dark:text-white">
                    {s.nsm} / {s.npsn}
                  </td>
                  <td className="py-3.5 px-4 font-bold text-emerald-800 dark:text-emerald-300">
                    {s.zoning_radius_km} km
                  </td>
                  <td className="py-3.5 px-4 font-semibold text-slate-800 dark:text-white">
                    {s.quota_zonasi} / {s.quota_afirmasi} / {s.quota_prestasi || 40} / {s.quota_mutasi || 20}
                  </td>
                  <td className="py-3.5 px-4">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                        s.status === 'active'
                          ? 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                          : 'bg-slate-100 dark:bg-slate-800/80 text-slate-500 dark:text-white'
                      }`}
                    >
                      {s.status === 'active' ? 'Aktif' : 'Non-Aktif'}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-center whitespace-nowrap min-w-[130px]">
                    <div className="inline-flex items-center justify-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSchool(s);
                          setIsNew(false);
                        }}
                        className="w-8 h-8 inline-flex items-center justify-center bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg transition-all shadow-2xs shrink-0 active:scale-95 cursor-pointer"
                        title="Edit Madrasah"
                      >
                        <Edit className="w-3.5 h-3.5" />
                      </button>
                      {onDeleteSchool && (
                        <button
                          type="button"
                          onClick={() => handleOpenDelete(s)}
                          className="w-8 h-8 inline-flex items-center justify-center bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/25 text-rose-600 border border-rose-300 dark:border-rose-500/40 rounded-lg transition-all shadow-2xs shrink-0 active:scale-95 cursor-pointer"
                          title="Hapus Madrasah & Seluruh Data Terkait"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* CASCADE DELETE CONFIRMATION MODAL */}
      {schoolToDelete && cascadeStats && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white dark:bg-[#111c2d] rounded-2xl max-w-lg w-full max-h-[92vh] overflow-y-auto p-6 shadow-2xl border border-rose-200 dark:border-rose-500/30 space-y-5 animate-in fade-in my-auto">
            <div className="flex items-start gap-3.5">
              <div className="p-3 bg-rose-100 dark:bg-rose-500/15 text-rose-600 rounded-2xl shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <div className="text-[11px] font-bold text-rose-600 uppercase tracking-wider">
                  Hapus Madrasah &amp; Seluruh Data Terikat (Cascade Delete)
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
                  Yakin ingin menghapus {schoolToDelete.school_name}?
                </h3>
              </div>
            </div>

            {/* Impact Breakdown Cards */}
            <div className="p-4 bg-rose-50/70 dark:bg-rose-500/10 border border-rose-200/80 rounded-xl space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-rose-900 dark:text-rose-200">
                <ShieldAlert className="w-4 h-4 text-rose-600" />
                <span>Rincian Data yang Akan Dihapus Secara Permanen:</span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="bg-white dark:bg-[#111c2d] p-2.5 rounded-lg border border-rose-200 dark:border-rose-500/30 shadow-2xs">
                  <div className="text-base font-black text-rose-700 dark:text-rose-400">{cascadeStats.applicationCount}</div>
                  <div className="text-[10px] text-slate-600 dark:text-white font-semibold mt-0.5">Pendaftar Masuk</div>
                </div>
                <div className="bg-white dark:bg-[#111c2d] p-2.5 rounded-lg border border-rose-200 dark:border-rose-500/30 shadow-2xs">
                  <div className="text-base font-black text-rose-700 dark:text-rose-400">{cascadeStats.documentCount}</div>
                  <div className="text-[10px] text-slate-600 dark:text-white font-semibold mt-0.5">Berkas Dokumen</div>
                </div>
                <div className="bg-white dark:bg-[#111c2d] p-2.5 rounded-lg border border-rose-200 dark:border-rose-500/30 shadow-2xs">
                  <div className="text-base font-black text-rose-700 dark:text-rose-400">{cascadeStats.userCount}</div>
                  <div className="text-[10px] text-slate-600 dark:text-white font-semibold mt-0.5">Akun Panitia &amp; Murid</div>
                </div>
              </div>
              <p className="text-[11px] text-rose-800 dark:text-rose-300 leading-relaxed">
                Tindakan ini tidak dapat dibatalkan. Seluruh formulir pendaftaran, data orang tua, riwayat nilai/zonasi, berkas dokumen, serta akun login yang terhubung dengan satuan madrasah ini akan dibersihkan dari database.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setSchoolToDelete(null)}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-white font-bold rounded-xl text-xs transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-xs shadow-xs transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Ya, Hapus Madrasah &amp; Semua Data Terikat</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit / Add Modal */}
      {editingSchool && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs overflow-y-auto p-2 sm:p-4 md:p-6 flex items-start sm:items-center justify-center min-h-screen">
          <div className="bg-white dark:bg-[#111c2d] rounded-2xl max-w-3xl w-full my-auto max-h-[calc(100vh-2rem)] sm:max-h-[calc(100vh-3.5rem)] flex flex-col shadow-2xl border border-slate-200 dark:border-slate-800/80 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            {/* Header (Always Visible at Top - Never Clipped) */}
            <div className="flex justify-between items-center px-5 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-[#111c2d] rounded-t-2xl shrink-0 sticky top-0 z-20">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <SchoolIcon className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-900 dark:text-white leading-tight">
                    {isNew ? 'Tambah Madrasah Baru' : `Edit Madrasah: ${editingSchool.school_name}`}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-white mt-0.5">
                    {isNew
                      ? 'Daftarkan satuan pendidikan madrasah baru ke sistem PPDB'
                      : 'Perbarui profil madrasah, kuota daya tampung, dan ketentuan daftar ulang'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingSchool(null)}
                className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
                title="Tutup Formulir"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Form with Scrollable Content & Pinned Footer */}
            <form onSubmit={handleSave} className="flex-1 flex flex-col min-h-0 overflow-hidden">
              <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4 text-xs overscroll-contain">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2 bg-emerald-50/50 dark:bg-emerald-500/10 p-3.5 rounded-xl border border-emerald-200/80 dark:border-emerald-500/30">
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block font-bold text-slate-800 dark:text-white text-xs flex items-center gap-1.5">
                      <SchoolIcon className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                      <span>Nama Resmi Madrasah Terdaftar <span className="text-rose-600 font-black">*</span></span>
                    </label>
                    <span className="text-[10px] text-emerald-800 dark:text-emerald-300 font-semibold bg-emerald-100/70 dark:bg-emerald-500/15 px-2 py-0.5 rounded-md border border-emerald-300/60">
                      Wajib Diisi
                    </span>
                  </div>
                  <input
                    type="text"
                    value={editingSchool.school_name}
                    onChange={(e) => setEditingSchool({ ...editingSchool, school_name: e.target.value })}
                    placeholder="Contoh: MAN 1 Kota Jakarta / MTsN 2 Sleman / MI Al-Hikmah"
                    className="w-full px-3.5 py-2.5 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-white/70 placeholder:font-normal focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none text-xs shadow-2xs"
                    required
                  />
                  <p className="text-[11px] text-slate-500 dark:text-white mt-1.5 leading-relaxed">
                    Nama resmi ini akan langsung tampil pada daftar madrasah di landing page, formulir pendaftaran murid, kop surat bukti kelulusan, dan portal panitia PPDB.
                  </p>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-white mb-1">
                    Kode Unik Madrasah *
                    <span className="text-[10px] text-slate-400 dark:text-white font-normal ml-1">(Format No. Reg, cth: MAN01)</span>
                  </label>
                  <input
                    type="text"
                    value={editingSchool.school_code || ''}
                    onChange={(e) => setEditingSchool({ ...editingSchool, school_code: e.target.value.toUpperCase() })}
                    placeholder="Contoh: MAN01, MTS01, MI01"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-lg font-mono uppercase font-bold text-emerald-800 dark:text-emerald-300 focus:ring-2 focus:ring-emerald-500 outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-white mb-1">Jenjang *</label>
                  <select
                    value={editingSchool.level}
                    onChange={(e) => setEditingSchool({ ...editingSchool, level: e.target.value as any })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                  >
                    <option value="MI">MI (Madrasah Ibtidaiyah)</option>
                    <option value="MTs">MTs (Madrasah Tsanawiyah)</option>
                    <option value="MA">MA (Madrasah Aliyah)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-white mb-1">Radius Zonasi (km) *</label>
                  <input
                    type="number"
                    step="0.5"
                    value={editingSchool.zoning_radius_km}
                    onChange={(e) => setEditingSchool({ ...editingSchool, zoning_radius_km: parseFloat(e.target.value) || 1 })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                    required
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-semibold text-slate-700 dark:text-white">
                      Titik Koordinat (Latitude)
                    </label>
                    <button
                      type="button"
                      onClick={handleDetectCurrentLocationForModal}
                      disabled={isLocatingSchool}
                      className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-50 dark:bg-blue-500/10 hover:bg-blue-100 dark:hover:bg-blue-500/25 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-500/30 rounded-md text-[10px] font-bold transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      <Navigation className={`w-3 h-3 ${isLocatingSchool ? 'animate-spin' : ''}`} />
                      <span>{isLocatingSchool ? 'Mendeteksi...' : 'Gunakan Lokasi Sekarang'}</span>
                    </button>
                  </div>
                  <input
                    type="number"
                    step="any"
                    value={editingSchool.latitude ?? -6.2}
                    onChange={(e) => setEditingSchool({ ...editingSchool, latitude: parseFloat(e.target.value) || 0 })}
                    placeholder="Contoh: -6.96415"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-lg font-mono focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-white mb-1">
                    Titik Koordinat (Longitude)
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={editingSchool.longitude ?? 106.8}
                    onChange={(e) => setEditingSchool({ ...editingSchool, longitude: parseFloat(e.target.value) || 0 })}
                    placeholder="Contoh: 109.05663"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-lg font-mono focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-white mb-1">NSM</label>
                  <input
                    type="text"
                    value={editingSchool.nsm}
                    onChange={(e) => setEditingSchool({ ...editingSchool, nsm: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-lg font-mono focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-white mb-1">NPSN</label>
                  <input
                    type="text"
                    value={editingSchool.npsn}
                    onChange={(e) => setEditingSchool({ ...editingSchool, npsn: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-lg font-mono focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 dark:text-white mb-1">Alamat Lengkap</label>
                  <input
                    type="text"
                    value={editingSchool.address}
                    onChange={(e) => setEditingSchool({ ...editingSchool, address: e.target.value })}
                    placeholder="Contoh: Jl. Madrasah No. 1, Kelurahan..."
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-white mb-1">Nama Kepala Madrasah</label>
                  <input
                    type="text"
                    value={editingSchool.principal_name || ''}
                    onChange={(e) => setEditingSchool({ ...editingSchool, principal_name: e.target.value })}
                    placeholder="Nama beserta gelar Kepala Madrasah"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-white mb-1">No. Kontak / Telepon Madrasah</label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={13}
                    pattern="[0-9]{10,13}"
                    value={editingSchool.contact_phone || ''}
                    onChange={(e) => setEditingSchool({ ...editingSchool, contact_phone: formatPhoneOnChange(e.target.value) })}
                    onBlur={() => setEditingSchool({ ...editingSchool, contact_phone: normalizeIndonesianPhone(editingSchool.contact_phone) })}
                    placeholder="Contoh: 081234567890"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 dark:text-white mb-1">Logo Resmi Madrasah (Upload Google Drive)</label>
                  <div className="flex items-center gap-3 p-3 bg-slate-50 dark:bg-[#0e1726] border border-slate-200 dark:border-slate-800/80 rounded-xl">
                    {editingSchool.logo_url ? (
                      <div className="relative group shrink-0">
                        <img
                          src={normalizeImageUrl(editingSchool.logo_url)}
                          alt="Logo"
                          className="w-12 h-12 object-contain rounded-lg border bg-white dark:bg-[#111c2d] p-0.5"
                          referrerPolicy="no-referrer"
                          onError={(e) => handleImageError(e, '/logo.png')}
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            if (editingSchool.school_id) {
                              await storageService.deleteSchoolLogo(editingSchool.school_id);
                            }
                            setEditingSchool({ ...editingSchool, logo_url: '' });
                            showToast('Logo madrasah dihapus dari Google Drive & database', 'info');
                          }}
                          className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-rose-500 text-white rounded-full flex items-center justify-center text-[10px] shadow-xs cursor-pointer"
                          title="Hapus Logo"
                        >
                          <Trash2 className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="w-12 h-12 rounded-lg border-2 border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111c2d] flex items-center justify-center text-slate-400 dark:text-white text-[10px] shrink-0">
                        <ImageIcon className="w-4 h-4" />
                      </div>
                    )}
                    <div className="flex-1 space-y-1.5">
                      <div className="flex items-center gap-2">
                        <label className={`inline-flex items-center gap-1.5 px-3 py-1.5 ${isUploadingLogo ? 'bg-emerald-400 cursor-not-allowed' : 'bg-emerald-600 hover:bg-emerald-700 cursor-pointer'} text-white rounded-lg text-xs font-bold transition-colors shadow-xs`}>
                          {isUploadingLogo ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Upload className="w-3.5 h-3.5" />
                          )}
                          <span>{isUploadingLogo ? 'Mengunggah ke Drive...' : 'Unggah Gambar Logo'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            disabled={isUploadingLogo}
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) {
                                handleUploadLogo(file);
                                e.target.value = '';
                              }
                            }}
                          />
                        </label>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-white">
                        Gambar diunggah dan disimpan langsung ke Google Drive & Cloud Database madrasah.
                      </p>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-white mb-1">Kuota Zonasi</label>
                  <input
                    type="number"
                    value={editingSchool.quota_zonasi}
                    onChange={(e) => setEditingSchool({ ...editingSchool, quota_zonasi: parseInt(e.target.value) || 0 })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-white mb-1">Kuota Afirmasi</label>
                  <input
                    type="number"
                    value={editingSchool.quota_afirmasi}
                    onChange={(e) => setEditingSchool({ ...editingSchool, quota_afirmasi: parseInt(e.target.value) || 0 })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-white mb-1">Kuota Prestasi</label>
                  <input
                    type="number"
                    value={editingSchool.quota_prestasi || 0}
                    onChange={(e) => setEditingSchool({ ...editingSchool, quota_prestasi: parseInt(e.target.value) || 0 })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-white mb-1">Kuota Mutasi</label>
                  <input
                    type="number"
                    value={editingSchool.quota_mutasi || 0}
                    onChange={(e) => setEditingSchool({ ...editingSchool, quota_mutasi: parseInt(e.target.value) || 0 })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>

                {/* Pengaturan Isi Kop Surat Madrasah */}
                <div className="sm:col-span-2 pt-3 border-t border-slate-200 dark:border-slate-800/80">
                  <h4 className="text-xs font-bold text-blue-900 dark:text-blue-200 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                    <span>Pengaturan Isi Kop Surat Madrasah</span>
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-blue-50/40 dark:bg-blue-500/10 p-3.5 rounded-xl border border-blue-200/80">
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-white mb-1">Baris Atas Kop Surat (Kementerian / Yayasan)</label>
                      <input
                        type="text"
                        placeholder="KEMENTERIAN AGAMA REPUBLIK INDONESIA"
                        value={editingSchool.kop_header_line1 || ''}
                        onChange={(e) => setEditingSchool({ ...editingSchool, kop_header_line1: e.target.value })}
                        className="w-full px-2.5 py-1.5 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-white mb-1">Sub-Header Kop Surat (Panitia / Unit)</label>
                      <input
                        type="text"
                        placeholder="PANITIA PENERIMAAN MURID BARU (PPDB)"
                        value={editingSchool.kop_header_line2 || ''}
                        onChange={(e) => setEditingSchool({ ...editingSchool, kop_header_line2: e.target.value })}
                        className="w-full px-2.5 py-1.5 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-slate-700 dark:text-white mb-1">Judul Utama Madrasah di Kop Surat</label>
                      <input
                        type="text"
                        placeholder={editingSchool.school_name || 'Otomatis memakai Nama Madrasah jika dikosongkan'}
                        value={editingSchool.kop_title || ''}
                        onChange={(e) => setEditingSchool({ ...editingSchool, kop_title: e.target.value })}
                        className="w-full px-2.5 py-1.5 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg font-bold focus:ring-2 focus:ring-emerald-500 outline-none"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-slate-700 dark:text-white mb-1">Alamat &amp; Kontak di Kop Surat</label>
                      <input
                        type="text"
                        placeholder={`${editingSchool.address || 'Alamat Madrasah'}${editingSchool.contact_phone ? ` • Telp: ${editingSchool.contact_phone}` : ''}`}
                        value={editingSchool.kop_subtitle || ''}
                        onChange={(e) => setEditingSchool({ ...editingSchool, kop_subtitle: e.target.value })}
                        className="w-full px-2.5 py-1.5 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-slate-700 dark:text-white mb-1">Baris Identitas Tambahan (NSM / NPSN / Akreditasi)</label>
                      <input
                        type="text"
                        placeholder={`NSM: ${editingSchool.nsm || '-'} | NPSN: ${editingSchool.npsn || '-'}`}
                        value={editingSchool.kop_meta || ''}
                        onChange={(e) => setEditingSchool({ ...editingSchool, kop_meta: e.target.value })}
                        className="w-full px-2.5 py-1.5 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg font-mono focus:ring-2 focus:ring-emerald-500 outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Re-registration Schedule */}
                <div className="sm:col-span-2 pt-3 border-t border-slate-200 dark:border-slate-800/80">
                  <h4 className="text-xs font-bold text-emerald-900 dark:text-emerald-200 uppercase tracking-wider mb-2">
                    Jadwal & Ketentuan Daftar Ulang (Surat Keterangan Diterima)
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-emerald-50/50 dark:bg-emerald-500/10 p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-500/30">
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-white mb-1">Tanggal Mulai Daftar Ulang</label>
                      <input
                        type="date"
                        value={editingSchool.reregistration_start_date || ''}
                        onChange={(e) => setEditingSchool({ ...editingSchool, reregistration_start_date: e.target.value })}
                        className="w-full px-2.5 py-1.5 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-white mb-1">Batas Akhir Daftar Ulang</label>
                      <input
                        type="date"
                        value={editingSchool.reregistration_end_date || ''}
                        onChange={(e) => setEditingSchool({ ...editingSchool, reregistration_end_date: e.target.value })}
                        className="w-full px-2.5 py-1.5 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-white mb-1">Waktu / Jam Pelayanan</label>
                      <input
                        type="text"
                        placeholder="Contoh: 08.00 - 14.00 WIB"
                        value={editingSchool.reregistration_time || ''}
                        onChange={(e) => setEditingSchool({ ...editingSchool, reregistration_time: e.target.value })}
                        className="w-full px-2.5 py-1.5 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-white mb-1">Lokasi / Ruangan</label>
                      <input
                        type="text"
                        placeholder="Contoh: Sekretariat PPDB / PTSP"
                        value={editingSchool.reregistration_location || ''}
                        onChange={(e) => setEditingSchool({ ...editingSchool, reregistration_location: e.target.value })}
                        className="w-full px-2.5 py-1.5 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-slate-700 dark:text-white mb-1">Catatan Khusus Daftar Ulang</label>
                      <input
                        type="text"
                        placeholder="Contoh: Membawa berkas fisik asli dan fotokopi legalisir 2 rangkap."
                        value={editingSchool.reregistration_notes || ''}
                        onChange={(e) => setEditingSchool({ ...editingSchool, reregistration_notes: e.target.value })}
                        className="w-full px-2.5 py-1.5 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

              {/* Pinned Sticky Footer - Always Visible & Never Cut Off */}
              <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-3.5 bg-slate-50 dark:bg-[#0e1726] border-t border-slate-200/80 dark:border-slate-800/80 rounded-b-2xl shrink-0">
                <div className="text-[11px] text-slate-500 dark:text-white hidden sm:flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                  <span>Periksa kembali data madrasah sebelum menyimpan perubahan</span>
                </div>
                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={() => setEditingSchool(null)}
                    className="px-4 py-2 bg-white dark:bg-[#111c2d] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800/80 text-slate-700 dark:text-white font-bold rounded-xl text-xs transition-colors cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs shadow-xs transition-colors cursor-pointer"
                  >
                    {isNew ? 'Tambah Madrasah Baru' : 'Simpan Data Madrasah'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
