import React, { useState, useEffect } from 'react';
import { Check, Save, School as SchoolIcon, Upload, Image as ImageIcon, Trash2, Calendar, Clock, MapPin, FileCheck, Info, RefreshCw, CheckCircle2, Navigation, FileText } from 'lucide-react';
import { School } from '../../types/sipma';
import { normalizeImageUrl, handleImageError, compressAndResizeImage } from '../../utils/imageUrl';
import { normalizeIndonesianPhone, formatPhoneOnChange } from '../../utils/phone';
import { DetailedGeoAddress, reverseGeocodeDetailed } from '../../utils/geo';
import { storageService } from '../../services/storageService';
import { SchoolLocationSettingMap } from '../map/SchoolLocationSettingMap';
import { useFeedback } from '../../context/FeedbackContext';

interface Props {
  school: School;
  onSave: (updatedSchool: School) => void;
}

export const SchoolSettings: React.FC<Props> = ({ school, onSave }) => {
  const { showAlert, showToast, showLoading, hideLoading } = useFeedback();
  const safeSchool: School = school || storageService.getSchools()[0] || {
    school_id: '',
    npsn: '',
    school_name: '',
    level: 'MI',
    status: 'active',
    address: '',
    village: '',
    district: '',
    city: '',
    province: '',
    latitude: -6.964,
    longitude: 109.056,
    radius_zonasi_km: 1,
    zoning_radius_km: 1,
    quota_total: 0,
    quota_zonasi: 0,
    quota_afirmasi: 0,
    quota_prestasi: 0,
    quota_mutasi: 0,
    quota_percentage_zonasi: 50,
    quota_percentage_afirmasi: 20,
    quota_percentage_prestasi: 20,
    quota_percentage_mutasi: 10,
  };

  const [formData, setFormData] = useState<School>({ ...safeSchool });
  const [isSaved, setIsSaved] = useState<boolean>(false);
  const [isUploadingLogo, setIsUploadingLogo] = useState<boolean>(false);
  const [isLocatingSchool, setIsLocatingSchool] = useState<boolean>(false);

  useEffect(() => {
    if (school?.school_id) {
      setFormData({ ...school });
    }
  }, [school?.school_id]);

  const applyDetectedSchoolAddress = (
    details: DetailedGeoAddress | undefined,
    lat: number,
    lng: number
  ) => {
    setFormData((prev) => {
      const fullAddrParts = [
        details?.streetAddress,
        details?.village,
        details?.district,
        details?.city,
        details?.province,
      ].filter(Boolean);
      const formattedAddress =
        fullAddrParts.length > 0
          ? fullAddrParts.join(', ')
          : details?.displayName || prev.address;
      return {
        ...prev,
        latitude: lat,
        longitude: lng,
        address: formattedAddress,
        village: details?.village || prev.village || '',
        district: details?.district || prev.district || '',
        city: details?.city || prev.city || '',
        province: details?.province || prev.province || '',
      };
    });
  };

  const handleDetectCurrentSchoolLocation = () => {
    if (!navigator.geolocation) {
      showAlert('Geolokasi Tidak Didukung', 'Browser Anda tidak mendukung deteksi lokasi GPS.', 'warning');
      return;
    }
    setIsLocatingSchool(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const details = await reverseGeocodeDetailed(lat, lng);
        applyDetectedSchoolAddress(details, lat, lng);
        setIsLocatingSchool(false);
        showToast(
          details.streetAddress || details.city
            ? `Lokasi & alamat madrasah terdeteksi: ${details.streetAddress || details.displayName}`
            : 'Koordinat lokasi madrasah berhasil dideteksi dari GPS!',
          'success'
        );
      },
      () => {
        setIsLocatingSchool(false);
        showAlert(
          'Izin Lokasi Diperlukan',
          'Gagal membaca GPS perangkat. Pastikan izin lokasi browser telah diaktifkan.',
          'error'
        );
      },
      { enableHighAccuracy: true, timeout: 12000 }
    );
  };

  useEffect(() => {
    const handleDriveMissing = (e: any) => {
      const missingId = e?.detail?.fileId;
      if (missingId && formData.logo_url && (formData.logo_url.includes(missingId) || formData.logo_url === e?.detail?.currentSrc)) {
        setFormData((prev) => ({ ...prev, logo_url: '' }));
      }
    };
    window.addEventListener('sipma:drive_file_missing', handleDriveMissing);
    return () => window.removeEventListener('sipma:drive_file_missing', handleDriveMissing);
  }, [formData.logo_url]);

  const handleUploadSchoolLogo = async (file: File) => {
    if (!file) return;
    setIsUploadingLogo(true);
    showLoading('Mengunggah logo madrasah ke Google Drive...', 'Sistem sedang mengompresi dan menyimpan logo ke Google Drive & Cloud Database...', 'upload');
    try {
      const compressed = await compressAndResizeImage(file, 800, 800, 0.88);
      const res = await storageService.uploadSchoolLogo(
        formData.school_id,
        formData.school_name,
        compressed.base64,
        compressed.fileName
      );
      hideLoading();
      setIsUploadingLogo(false);
      const effectiveLogoUrl = res.logo_url || compressed.base64;
      const updated = { ...formData, logo_url: effectiveLogoUrl };
      setFormData(updated);
      onSave(updated);
      showAlert('Logo Madrasah Tersimpan', 'Logo madrasah berhasil disimpan langsung ke Google Drive dan database!', 'success');
    } catch (err: any) {
      hideLoading();
      setIsUploadingLogo(false);
      showAlert('Gagal Memproses Gambar', err?.message || 'Format gambar tidak dapat diproses.', 'error');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = normalizeIndonesianPhone(formData.contact_phone);
    const updated = { ...formData, contact_phone: cleanPhone };
    setFormData(updated);
    onSave(updated);
    setIsSaved(true);
    showAlert('Pengaturan Tersimpan', 'Pengaturan madrasah dan kuota penerimaan berhasil disimpan.', 'success');
    setTimeout(() => setIsSaved(false), 3000);
  };

  return (
    <div className="space-y-6" id="sipma-school-settings">
      {/* Main Form */}
      <form onSubmit={handleSubmit} className="bg-white dark:bg-[#111c2d] p-6 rounded-2xl border border-slate-200 dark:border-slate-800/80 shadow-xs space-y-6">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-2">
          Identitas Madrasah
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-5 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 dark:text-white mb-1">Nama Madrasah *</label>
            <input
              type="text"
              value={formData.school_name}
              onChange={(e) => setFormData({ ...formData, school_name: e.target.value })}
              className="w-full px-3.5 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
              required
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-white mb-1">
              Kode Unik Madrasah *
              <span className="text-[10px] text-slate-400 dark:text-white font-normal ml-1">(Format No. Reg: SIPMA-KODE-URUT)</span>
            </label>
            <input
              type="text"
              value={formData.school_code || ''}
              onChange={(e) => setFormData({ ...formData, school_code: e.target.value.toUpperCase() })}
              placeholder="Contoh: MAN01, MTS01, MI01"
              className="w-full px-3.5 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl font-mono uppercase font-bold text-emerald-800 dark:text-emerald-300 focus:ring-2 focus:ring-emerald-500 outline-none"
              required
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-white mb-1">Jenjang Madrasah</label>
            <select
              value={formData.level}
              onChange={(e) => setFormData({ ...formData, level: e.target.value as any })}
              className="w-full px-3.5 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
            >
              <option value="MI">MI (Madrasah Ibtidaiyah)</option>
              <option value="MTs">MTs (Madrasah Tsanawiyah)</option>
              <option value="MA">MA (Madrasah Aliyah)</option>
            </select>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-white mb-1">Nomor Statistik Madrasah (NSM)</label>
            <input
              type="text"
              value={formData.nsm}
              onChange={(e) => setFormData({ ...formData, nsm: e.target.value })}
              className="w-full px-3.5 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl font-mono focus:ring-2 focus:ring-emerald-500 outline-none"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-white mb-1">NPSN</label>
            <input
              type="text"
              value={formData.npsn}
              onChange={(e) => setFormData({ ...formData, npsn: e.target.value })}
              className="w-full px-3.5 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl font-mono focus:ring-2 focus:ring-emerald-500 outline-none"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-white mb-1">Nama Kepala Madrasah</label>
            <input
              type="text"
              value={formData.principal_name}
              onChange={(e) => setFormData({ ...formData, principal_name: e.target.value })}
              className="w-full px-3.5 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-white mb-1">No. Kontak / Telepon</label>
            <input
              type="tel"
              inputMode="numeric"
              maxLength={13}
              pattern="[0-9]{10,13}"
              value={formData.contact_phone}
              onChange={(e) => setFormData({ ...formData, contact_phone: formatPhoneOnChange(e.target.value) })}
              onBlur={() => setFormData({ ...formData, contact_phone: normalizeIndonesianPhone(formData.contact_phone) })}
              placeholder="0812xxxxxxxx"
              className="w-full px-3.5 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
            />
          </div>

          <div className="sm:col-span-2 md:col-span-3">
            <div className="flex items-center justify-between mb-1.5 flex-wrap gap-2">
              <label className="font-semibold text-slate-800 dark:text-white flex items-center gap-1.5">
                <ImageIcon className="w-4 h-4 text-emerald-600" />
                <span>Logo Resmi Madrasah (Google Drive & Database Cloud)</span>
              </label>
              {formData.logo_url && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30">
                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                  Tersimpan di Cloud Database
                </span>
              )}
            </div>
            <div className="p-4 bg-slate-50/80 dark:bg-[#0e1726]/80 rounded-xl border border-slate-200 dark:border-slate-800/80 space-y-3">
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                {formData.logo_url ? (
                  <div className="relative group shrink-0">
                    <img
                      src={normalizeImageUrl(formData.logo_url)}
                      alt="Logo Madrasah"
                      className="w-20 h-20 object-contain rounded-xl border-2 border-emerald-200 dark:border-emerald-500/30 bg-white dark:bg-[#111c2d] p-1.5 shadow-sm"
                      referrerPolicy="no-referrer"
                      onError={(e) => handleImageError(e, '/logo.png')}
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        showLoading('Menghapus logo madrasah...', 'Menghapus logo dari Google Drive dan database...', 'delete');
                        try {
                          if (formData.school_id) {
                            await storageService.deleteSchoolLogo(formData.school_id);
                          }
                          const updated = { ...formData, logo_url: '' };
                          setFormData(updated);
                          onSave(updated);
                          hideLoading();
                          showToast('Logo madrasah berhasil dihapus dari Google Drive & database.', 'info');
                        } catch {
                          hideLoading();
                        }
                      }}
                      title="Hapus Logo Madrasah"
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
                            handleUploadSchoolLogo(file);
                            e.target.value = '';
                          }
                        }}
                      />
                    </label>

                    {formData.logo_url && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (formData.school_id) {
                            await storageService.deleteSchoolLogo(formData.school_id);
                          }
                          const updated = { ...formData, logo_url: '' };
                          setFormData(updated);
                          onSave(updated);
                          showToast('Logo madrasah berhasil dihapus dari Google Drive & database.', 'info');
                        }}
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
              <p className="text-[11px] text-slate-500 dark:text-white">
                Logo ini akan otomatis dicantumkan pada <strong>Kop Surat Bukti Pendaftaran</strong>, <strong>Surat Dispensasi</strong>, dan <strong>Surat Keterangan Hasil Seleksi (SKL)</strong>.
              </p>
            </div>
          </div>

          <div className="sm:col-span-2 md:col-span-3 space-y-2">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <label className="block font-semibold text-slate-700 dark:text-white">Alamat Lengkap Madrasah</label>
              <button
                type="button"
                onClick={handleDetectCurrentSchoolLocation}
                disabled={isLocatingSchool}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 dark:bg-blue-500/10 hover:bg-blue-100 dark:hover:bg-blue-500/25 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30 rounded-lg text-[11px] font-bold transition-colors disabled:opacity-50 cursor-pointer"
              >
                <Navigation className={`w-3.5 h-3.5 text-blue-600 ${isLocatingSchool ? 'animate-spin' : ''}`} />
                <span>{isLocatingSchool ? 'Mendeteksi Alamat...' : 'Gunakan Lokasi Sekarang'}</span>
              </button>
            </div>
            <input
              type="text"
              value={formData.address}
              onChange={(e) => setFormData({ ...formData, address: e.target.value })}
              placeholder="Alamat lengkap madrasah (otomatis terisi saat menggunakan lokasi sekarang)"
              className="w-full px-3.5 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-white mb-1">Kelurahan / Desa</label>
            <input
              type="text"
              value={formData.village || ''}
              onChange={(e) => setFormData({ ...formData, village: e.target.value })}
              placeholder="Kelurahan / Desa"
              className="w-full px-3.5 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-white mb-1">Kecamatan</label>
            <input
              type="text"
              value={formData.district || ''}
              onChange={(e) => setFormData({ ...formData, district: e.target.value })}
              placeholder="Kecamatan"
              className="w-full px-3.5 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-white mb-1">Kabupaten / Kota</label>
            <input
              type="text"
              value={formData.city || ''}
              onChange={(e) => setFormData({ ...formData, city: e.target.value })}
              placeholder="Kabupaten / Kota"
              className="w-full px-3.5 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-white mb-1">Daya Tampung Kuota Zonasi (Murid)</label>
            <input
              type="number"
              min={1}
              value={formData.quota_zonasi}
              onChange={(e) => setFormData({ ...formData, quota_zonasi: parseInt(e.target.value) || 0 })}
              className="w-full px-3.5 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl font-bold focus:ring-2 focus:ring-emerald-500 outline-none"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-white mb-1">Daya Tampung Kuota Afirmasi (Murid)</label>
            <input
              type="number"
              min={1}
              value={formData.quota_afirmasi}
              onChange={(e) => setFormData({ ...formData, quota_afirmasi: parseInt(e.target.value) || 0 })}
              className="w-full px-3.5 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl font-bold focus:ring-2 focus:ring-emerald-500 outline-none"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-white mb-1">Daya Tampung Kuota Prestasi (Murid)</label>
            <input
              type="number"
              min={0}
              value={formData.quota_prestasi || 0}
              onChange={(e) => setFormData({ ...formData, quota_prestasi: parseInt(e.target.value) || 0 })}
              className="w-full px-3.5 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl font-bold focus:ring-2 focus:ring-emerald-500 outline-none"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-white mb-1">Daya Tampung Kuota Mutasi (Murid)</label>
            <input
              type="number"
              min={0}
              value={formData.quota_mutasi || 0}
              onChange={(e) => setFormData({ ...formData, quota_mutasi: parseInt(e.target.value) || 0 })}
              className="w-full px-3.5 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl font-bold focus:ring-2 focus:ring-emerald-500 outline-none"
            />
          </div>
        </div>

        {/* Section: Jadwal & Ketentuan Daftar Ulang */}
        <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800/80 space-y-4">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 flex items-center justify-center">
              <Calendar className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Jadwal & Ketentuan Pelaksanaan Daftar Ulang
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-white">
                Informasi jadwal di bawah ini akan otomatis tercantum pada <strong>Surat Keterangan Diterima (Kelulusan Seleksi)</strong> yang dicetak dan diunduh oleh calon siswa yang lulus.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-5 text-xs bg-slate-50/80 dark:bg-[#0e1726]/80 p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800/80">
            <div>
              <label className="block font-semibold text-slate-700 dark:text-white mb-1 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                <span>Tanggal Mulai Daftar Ulang</span>
              </label>
              <input
                type="date"
                value={formData.reregistration_start_date || ''}
                onChange={(e) => setFormData({ ...formData, reregistration_start_date: e.target.value })}
                className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-medium"
              />
              <span className="text-[10px] text-slate-400 dark:text-white mt-0.5 block">Hari pertama layanan daftar ulang</span>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-white mb-1 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-rose-600" />
                <span>Batas Akhir / Penutupan Daftar Ulang</span>
              </label>
              <input
                type="date"
                value={formData.reregistration_end_date || ''}
                onChange={(e) => setFormData({ ...formData, reregistration_end_date: e.target.value })}
                className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-medium"
              />
              <span className="text-[10px] text-slate-400 dark:text-white mt-0.5 block">Batas akhir sebelum hak penerimaan dibatalkan</span>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-white mb-1 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-blue-600" />
                <span>Jam / Waktu Pelayanan</span>
              </label>
              <input
                type="text"
                value={formData.reregistration_time || ''}
                onChange={(e) => setFormData({ ...formData, reregistration_time: e.target.value })}
                placeholder="Contoh: 08.00 - 14.00 WIB (Senin - Sabtu)"
                className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
              />
              <span className="text-[10px] text-slate-400 dark:text-white mt-0.5 block">Jam operasional panitia di madrasah</span>
            </div>

            <div className="sm:col-span-2 md:col-span-3">
              <label className="block font-semibold text-slate-700 dark:text-white mb-1 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-amber-600" />
                <span>Ruangan / Lokasi Pelaksanaan Daftar Ulang</span>
              </label>
              <input
                type="text"
                value={formData.reregistration_location || ''}
                onChange={(e) => setFormData({ ...formData, reregistration_location: e.target.value })}
                placeholder="Contoh: Ruang Pelayanan Terpadu Satu Pintu (PTSP) / Sekretariat Panitia PPDB Gedung A Lantai 1"
                className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
              />
            </div>

            <div className="sm:col-span-2 md:col-span-3">
              <label className="block font-semibold text-slate-700 dark:text-white mb-1 flex items-center gap-1.5">
                <FileCheck className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                <span>Catatan / Persyaratan Khusus Tambahan</span>
              </label>
              <textarea
                rows={2}
                value={formData.reregistration_notes || ''}
                onChange={(e) => setFormData({ ...formData, reregistration_notes: e.target.value })}
                placeholder="Contoh: Wajib didampingi orang tua/wali, berseragam rapi, dan membawa seluruh berkas asli beserta fotokopi legalisir 2 rangkap."
                className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none resize-none"
              />
            </div>
          </div>

          {/* Live Preview of Reregistration Info on Acceptance Letter */}
          <div className="p-4 bg-emerald-50/60 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 rounded-xl space-y-1.5 text-xs text-emerald-950 dark:text-emerald-200">
            <div className="font-bold flex items-center gap-1.5 text-emerald-900 dark:text-emerald-200">
              <Info className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span>Preview Tampilan Jadwal Pada Surat Keterangan Diterima:</span>
            </div>
            <div className="bg-white dark:bg-[#111c2d] p-3 rounded-lg border border-emerald-200/80 dark:border-emerald-500/30 font-serif text-[11.5px] leading-relaxed space-y-1 text-slate-800 dark:text-white">
              <div>
                <strong>• Periode Pelaksanaan:</strong>{' '}
                {formData.reregistration_start_date && formData.reregistration_end_date
                  ? `${formData.reregistration_start_date} s.d. ${formData.reregistration_end_date}`
                  : formData.reregistration_start_date
                  ? `Mulai ${formData.reregistration_start_date}`
                  : 'Sesuai Pengumuman Resmi Madrasah'}
              </div>
              <div>
                <strong>• Waktu Pelayanan:</strong> {formData.reregistration_time || '08.00 - 14.00 WIB'}
              </div>
              <div>
                <strong>• Tempat / Lokasi:</strong>{' '}
                {formData.reregistration_location || `Sekretariat Panitia PPDB ${formData.school_name || 'Madrasah'}`}
              </div>
              {formData.reregistration_notes && (
                <div>
                  <strong>• Ketentuan Khusus:</strong> {formData.reregistration_notes}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Section: Pengaturan Isi Kop Surat Madrasah */}
        <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800/80 space-y-4">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-blue-100 dark:bg-blue-500/15 text-blue-800 dark:text-blue-300 flex items-center justify-center">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Pengaturan Isi Kop Surat Resmi Madrasah
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-white">
                Kustomisasi baris kop surat untuk <strong>Bukti Pendaftaran</strong>, <strong>Surat Dispensasi</strong>, dan <strong>Surat Keterangan Diterima</strong>. Kosongkan bila ingin menggunakan format standar otomatis.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs bg-slate-50/80 dark:bg-[#0e1726]/80 p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800/80">
            <div>
              <label className="block font-semibold text-slate-700 dark:text-white mb-1">
                Baris Atas Kop Surat (Kementerian / Yayasan)
              </label>
              <input
                type="text"
                value={formData.kop_header_line1 || ''}
                onChange={(e) => setFormData({ ...formData, kop_header_line1: e.target.value })}
                placeholder="KEMENTERIAN AGAMA REPUBLIK INDONESIA"
                className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-white mb-1">
                Baris Sub-Header Kop Surat (Panitia / Unit)
              </label>
              <input
                type="text"
                value={formData.kop_header_line2 || ''}
                onChange={(e) => setFormData({ ...formData, kop_header_line2: e.target.value })}
                placeholder="PANITIA PENERIMAAN MURID BARU (PPDB)"
                className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 dark:text-white mb-1">
                Nama Utama Madrasah di Kop Surat
              </label>
              <input
                type="text"
                value={formData.kop_title || ''}
                onChange={(e) => setFormData({ ...formData, kop_title: e.target.value })}
                placeholder={formData.school_name || 'Nama Madrasah (Otomatis menggunakan Nama Madrasah jika kosong)'}
                className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-xl font-bold focus:ring-2 focus:ring-emerald-500 outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 dark:text-white mb-1">
                Alamat, Telepon, &amp; Email di Kop Surat
              </label>
              <input
                type="text"
                value={formData.kop_subtitle || ''}
                onChange={(e) => setFormData({ ...formData, kop_subtitle: e.target.value })}
                placeholder={`${formData.address || 'Jl. Madrasah No. 1'} • Telp: ${formData.contact_phone || '-'}`}
                className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 dark:text-white mb-1">
                Baris Identitas Tambahan (NSM / NPSN / Akreditasi / Website)
              </label>
              <input
                type="text"
                value={formData.kop_meta || ''}
                onChange={(e) => setFormData({ ...formData, kop_meta: e.target.value })}
                placeholder={`NSM: ${formData.nsm || '-'} | NPSN: ${formData.npsn || '-'}`}
                className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-xl font-mono focus:ring-2 focus:ring-emerald-500 outline-none"
              />
            </div>
          </div>

          {/* Live Kop Surat Preview */}
          <div className="p-4 bg-white dark:bg-[#111c2d] border-2 border-slate-300 dark:border-slate-700 rounded-xl shadow-2xs">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-white mb-2">
              Pratinjau Kop Surat Resmi:
            </div>
            <div className="flex items-center gap-4 border-b-2 border-double border-slate-900 pb-3">
              <div className="w-14 h-14 flex items-center justify-center shrink-0">
                {formData.logo_url ? (
                  <img
                    src={normalizeImageUrl(formData.logo_url)}
                    alt="Logo Kop"
                    className="w-14 h-14 object-contain"
                    referrerPolicy="no-referrer"
                    onError={(e) => handleImageError(e, '/logo.png')}
                  />
                ) : (
                  <div className="w-12 h-12 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 flex items-center justify-center text-slate-400 dark:text-white text-[10px] font-bold">
                    LOGO
                  </div>
                )}
              </div>
              <div className="flex-1 text-center font-serif text-slate-900 dark:text-white">
                <div className="text-[11px] font-bold uppercase tracking-wide">
                  {formData.kop_header_line1 || 'KEMENTERIAN AGAMA REPUBLIK INDONESIA'}
                </div>
                <div className="text-[10px] font-bold uppercase tracking-wide text-slate-700 dark:text-white">
                  {formData.kop_header_line2 || 'PANITIA PENERIMAAN MURID BARU (PPDB)'}
                </div>
                <div className="text-sm sm:text-base font-black uppercase tracking-wide mt-0.5">
                  {formData.kop_title || formData.school_name || 'NAMA MADRASAH'}
                </div>
                <div className="text-[10px] text-slate-600 dark:text-white mt-0.5">
                  {formData.kop_subtitle ||
                    `${formData.address || 'Alamat Lengkap Madrasah'}${formData.contact_phone ? ` • Telp: ${formData.contact_phone}` : ''}${formData.contact_email ? ` • Email: ${formData.contact_email}` : ''}`}
                </div>
                <div className="text-[9.5px] text-slate-500 dark:text-white font-mono">
                  {formData.kop_meta || `NSM: ${formData.nsm || '-'} | NPSN: ${formData.npsn || '-'}`}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex justify-end">
          <button
            type="submit"
            className="inline-flex items-center gap-2 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-xs transition-colors"
          >
            <Save className="w-4 h-4" />
            <span>Simpan Informasi Madrasah</span>
          </button>
        </div>
      </form>

      {/* Map Location & Radius Setting Component */}
      <div className="bg-white dark:bg-[#111c2d] p-6 rounded-2xl border border-slate-200 dark:border-slate-800/80 shadow-xs space-y-4">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-2">
          Titik Koordinat & Radius Zonasi di Peta
        </h3>
        <p className="text-xs text-slate-500 dark:text-white">
          Geser penanda pin hijau ke titik lokasi madrasah dan atur radius lingkaran zonasi maksimal dalam kilometer.
        </p>

        <SchoolLocationSettingMap
          school={formData}
          onAddressDetected={(details, lat, lng) => {
            applyDetectedSchoolAddress(details, lat, lng);
          }}
          onSaveLocation={(lat, lng, radius, detectedAddress) => {
            const fullAddrParts = [
              detectedAddress?.streetAddress,
              detectedAddress?.village,
              detectedAddress?.district,
              detectedAddress?.city,
              detectedAddress?.province,
            ].filter(Boolean);
            const updated: School = {
              ...formData,
              latitude: lat,
              longitude: lng,
              zoning_radius_km: radius,
              address:
                fullAddrParts.length > 0
                  ? fullAddrParts.join(', ')
                  : detectedAddress?.displayName || formData.address,
              village: detectedAddress?.village || formData.village || '',
              district: detectedAddress?.district || formData.district || '',
              city: detectedAddress?.city || formData.city || '',
              province: detectedAddress?.province || formData.province || '',
            };
            setFormData(updated);
            onSave(updated);
          }}
        />
      </div>
    </div>
  );
};
