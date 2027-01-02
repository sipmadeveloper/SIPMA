import React, { useState } from 'react';
import {
  X,
  CheckCircle,
  AlertCircle,
  XCircle,
  FileText,
  MapPin,
  User,
  Users,
  ExternalLink,
  ShieldCheck,
  Download,
  Image as ImageIcon,
  FolderDown,
  KeyRound,
} from 'lucide-react';
import {
  Application,
  StudentProfile,
  ParentData,
  SchoolOrigin,
  AddressData,
  DocumentItem,
  School,
} from '../../types/sipma';
import { formatDistanceIndonesian, formatCoordinates, checkZoningCompliance } from '../../utils/geo';
import { normalizeImageUrl } from '../../utils/imageUrl';
import { InteractiveLocationPicker } from '../map/InteractiveLocationPicker';
import { useFeedback } from '../../context/FeedbackContext';
import { downloadDocumentFile, downloadAllStudentDocuments } from '../../utils/fileDownload';
import { ResetPasswordModal } from '../common/ResetPasswordModal';
import { storageService } from '../../services/storageService';

interface Props {
  application: Application;
  student?: StudentProfile | null;
  parent?: ParentData | null;
  schoolOrigin?: SchoolOrigin | null;
  address?: AddressData | null;
  documents: DocumentItem[];
  school: School;
  initialTab?: 'profile' | 'location' | 'docs';
  onClose: () => void;
  onVerify: (status: 'terverifikasi' | 'perlu_perbaikan' | 'ditolak', notes: string) => void;
}

export const VerificationModal: React.FC<Props> = ({
  application,
  student,
  parent,
  schoolOrigin,
  address,
  documents,
  school,
  initialTab = 'profile',
  onClose,
  onVerify,
}) => {
  const { showAlert } = useFeedback();
  const [notes, setNotes] = useState<string>(application.verification_notes || '');
  const [activeTab, setActiveTab] = useState<'profile' | 'location' | 'docs'>(initialTab);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [showResetPassword, setShowResetPassword] = useState<boolean>(false);

  const handleAction = (status: 'terverifikasi' | 'perlu_perbaikan' | 'ditolak') => {
    if (status === 'perlu_perbaikan' && !notes.trim()) {
      showAlert(
        'Catatan Perbaikan Diperlukan',
        'Harap tuliskan catatan instruksi perbaikan agar calon murid mengetahui bagian mana yang perlu diperbaiki.',
        'warning'
      );
      return;
    }

    setIsSubmitting(true);
    setTimeout(() => {
      onVerify(status, notes);
      setIsSubmitting(false);
      onClose();
    }, 400);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white dark:bg-[#111c2d] rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 dark:border-slate-800/80 animate-in fade-in zoom-in-95">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-slate-200 dark:border-slate-800/80">
          <div>
            <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
              Verifikasi Berkas Calon Peserta Didik
            </div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">
              {student?.name || application.registration_number}
            </h3>
            <div className="text-xs text-slate-500 dark:text-white font-mono">
              No: {application.registration_number} | Jalur:{' '}
              <strong className="uppercase text-slate-800 dark:text-white">{application.pathway}</strong>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowResetPassword(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 dark:bg-amber-500/10 hover:bg-amber-100 dark:hover:bg-amber-500/25 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 rounded-xl text-xs font-bold transition-colors cursor-pointer"
              title="Reset Password Akun Murid Ini"
            >
              <KeyRound className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
              <span>Reset Password Akun</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {application.transferred_by_student && (
          <div className="bg-indigo-50 dark:bg-indigo-500/10 border-b border-indigo-100 dark:border-indigo-500/30 px-6 py-2.5 text-xs text-indigo-900 dark:text-indigo-200 flex items-center gap-2">
            <span className="font-bold bg-indigo-200 dark:bg-indigo-500/20 text-indigo-900 dark:text-indigo-200 px-2 py-0.5 rounded text-[10px] shrink-0">
              PEMINDAHAN MANDIRI MURID
            </span>
            <span>
              Pendaftar ini memindahkan berkas secara mandiri ke madrasah ini setelah tidak diterima di madrasah sebelumnya.
              {application.reroute_reason && ` (Catatan: "${application.reroute_reason}")`}
            </span>
          </div>
        )}

        {application.second_school_id && (
          <div className="bg-amber-50 dark:bg-amber-500/10 border-b border-amber-200 dark:border-amber-500/30 px-6 py-2 text-xs text-amber-950 dark:text-amber-200 flex items-center gap-2">
            <span className="font-bold bg-amber-200 dark:bg-amber-500/20 text-amber-900 dark:text-amber-200 px-2 py-0.5 rounded text-[10px] shrink-0">
              PILIHAN KE-2
            </span>
            <span>
              Madrasah cadangan pendaftar:{' '}
              <strong>
                {storageService.getSchoolById(application.second_school_id)?.school_name || application.second_school_id}
              </strong>
              {application.second_choice_status === 'offered' && ' (Menunggu konfirmasi pindah dari murid)'}
              {application.second_choice_status === 'declined' && ' (Murid menolak pindah ke pilihan ke-2)'}
            </span>
          </div>
        )}

        {/* Tab Navigation */}
        <div className="flex border-b border-slate-200 dark:border-slate-800/80 px-6 bg-slate-50 dark:bg-[#0e1726] text-xs font-semibold">
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={`py-3 px-4 border-b-2 transition-colors ${
              activeTab === 'profile'
                ? 'border-emerald-600 text-emerald-800 dark:text-emerald-300 font-bold bg-white dark:bg-[#111c2d]'
                : 'border-transparent text-slate-600 dark:text-white hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Biodata & Keluarga
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('location')}
            className={`py-3 px-4 border-b-2 transition-colors ${
              activeTab === 'location'
                ? 'border-emerald-600 text-emerald-800 dark:text-emerald-300 font-bold bg-white dark:bg-[#111c2d]'
                : 'border-transparent text-slate-600 dark:text-white hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Lokasi Rumah & Zonasi ({formatDistanceIndonesian(application.distance_km)})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('docs')}
            className={`py-3 px-4 border-b-2 transition-colors ${
              activeTab === 'docs'
                ? 'border-emerald-600 text-emerald-800 dark:text-emerald-300 font-bold bg-white dark:bg-[#111c2d]'
                : 'border-transparent text-slate-600 dark:text-white hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Dokumen Persyaratan ({documents.length})
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-6 text-xs">
          {activeTab === 'profile' && (
            <div className="space-y-6">
              {/* Pribadi */}
              <div className="p-4 bg-slate-50 dark:bg-[#0e1726] rounded-xl border border-slate-200 dark:border-slate-800/80 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                    <User className="w-4 h-4 text-emerald-600" />
                    <span>Data Pribadi</span>
                  </h4>
                  {student?.photo_url && (
                    <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-500/30">
                      ✓ Foto Profil Tersedia
                    </span>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row items-start gap-4">
                  <div className="flex flex-col items-center gap-1.5 shrink-0">
                    <div className="w-24 h-32 rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1726] flex items-center justify-center shadow-xs">
                      {student?.photo_url ? (
                        <img
                          src={normalizeImageUrl(student.photo_url)}
                          alt={student.name}
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="text-center p-2 text-slate-400 dark:text-white flex flex-col items-center justify-center">
                          <User className="w-10 h-10 text-slate-300 mb-1" />
                          <span className="text-[10px] font-semibold text-slate-500 dark:text-white">Belum Ada Foto</span>
                          <span className="text-[8px] text-slate-400 dark:text-white">Pas Foto 3 x 4</span>
                        </div>
                      )}
                    </div>
                    {student?.photo_url && (
                      <button
                        type="button"
                        onClick={() => {
                          const link = document.createElement('a');
                          link.href = normalizeImageUrl(student.photo_url!);
                          link.download = `PasFoto_${student.registration_number}.jpg`;
                          document.body.appendChild(link);
                          link.click();
                          document.body.removeChild(link);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 hover:underline cursor-pointer"
                        title="Unduh Pas Foto Calon Murid"
                      >
                        <Download className="w-3 h-3" />
                        <span>Unduh Foto</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 flex-1">
                    <div>
                      <span className="text-slate-500 dark:text-white">Nama Lengkap:</span>
                      <div className="font-semibold text-slate-900 dark:text-white">{student?.name || '-'}</div>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-white">NIK / NISN:</span>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {student?.nik} / {student?.nisn || '-'}
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-white">Jenis Kelamin / Agama:</span>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {student?.gender === 'L' ? 'Laki-laki' : 'Perempuan'} / {student?.religion}
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-white">Tempat, Tgl Lahir:</span>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {student?.birth_place || '-'}, {student?.birth_date || '-'}
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-white">No. Kartu Keluarga:</span>
                      <div className="font-semibold text-slate-900 dark:text-white font-mono">
                        {student?.family_card_number || '-'}
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-white">WhatsApp / Email:</span>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {student?.phone} / {student?.email}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Orang Tua */}
              <div className="p-4 bg-slate-50 dark:bg-[#0e1726] rounded-xl border border-slate-200 dark:border-slate-800/80 space-y-2">
                <h4 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                  <Users className="w-4 h-4 text-emerald-600" />
                  <span>Data Orang Tua / Wali</span>
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <span className="text-slate-500 dark:text-white">Nama Ayah:</span>
                    <div className="font-semibold text-slate-900 dark:text-white">{parent?.father_name || '-'}</div>
                    <div className="text-[11px] text-slate-500 dark:text-white">{parent?.father_job} ({parent?.father_income})</div>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-white">Nama Ibu:</span>
                    <div className="font-semibold text-slate-900 dark:text-white">{parent?.mother_name || '-'}</div>
                    <div className="text-[11px] text-slate-500 dark:text-white">{parent?.mother_job} ({parent?.mother_income})</div>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-white">Sekolah Asal:</span>
                    <div className="font-semibold text-slate-900 dark:text-white">{schoolOrigin?.school_name || '-'}</div>
                    <div className="text-[11px] text-slate-500 dark:text-white">NPSN: {schoolOrigin?.npsn_nsm || '-'}</div>
                  </div>
                </div>
              </div>

              {/* Alamat */}
              <div className="p-4 bg-slate-50 dark:bg-[#0e1726] rounded-xl border border-slate-200 dark:border-slate-800/80">
                <div className="text-slate-500 dark:text-white font-semibold mb-1">Alamat Domisili Sesuai KK:</div>
                <div className="text-slate-900 dark:text-white font-medium">
                  {address
                    ? `${address.street_address}, RT ${address.rt}/RW ${address.rw}, Kel. ${address.village}, Kec. ${address.district}, ${address.city}, ${address.province}`
                    : 'Belum diisi'}
                </div>
              </div>

              {/* Data Khusus Jalur Prestasi / Mutasi */}
              {application.pathway === 'prestasi' && (
                <div className="p-4 bg-amber-50/70 dark:bg-amber-500/10 rounded-xl border border-amber-200 dark:border-amber-500/30 space-y-2">
                  <h4 className="font-bold text-sm text-amber-900 dark:text-amber-200 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                    <span>Data Jalur Prestasi (Akademik/Non-Akademik/Tahfidz)</span>
                  </h4>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <span className="text-amber-800/80">Kategori:</span>
                      <div className="font-semibold text-slate-900 dark:text-white capitalize">{application.achievement_type || '-'}</div>
                    </div>
                    <div>
                      <span className="text-amber-800/80">Tingkat:</span>
                      <div className="font-semibold text-slate-900 dark:text-white capitalize">{application.achievement_level || '-'}</div>
                    </div>
                    <div>
                      <span className="text-amber-800/80">Nama Prestasi:</span>
                      <div className="font-semibold text-slate-900 dark:text-white">{application.achievement_name || '-'}</div>
                    </div>
                    <div>
                      <span className="text-amber-800/80">Peringkat / Capaian:</span>
                      <div className="font-semibold text-slate-900 dark:text-white">{application.achievement_rank || '-'}</div>
                    </div>
                  </div>
                </div>
              )}

              {application.pathway === 'mutasi' && (
                <div className="p-4 bg-blue-50/70 dark:bg-blue-500/10 rounded-xl border border-blue-200 dark:border-blue-500/30 space-y-2">
                  <h4 className="font-bold text-sm text-blue-900 dark:text-blue-200 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                    <span>Data Jalur Perpindahan Tugas Orang Tua (Mutasi)</span>
                  </h4>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div>
                      <span className="text-blue-800/80 dark:text-blue-300">Instansi / Perusahaan:</span>
                      <div className="font-semibold text-slate-900 dark:text-white">{application.mutation_parent_instansi || '-'}</div>
                    </div>
                    <div>
                      <span className="text-blue-800/80">Nomor SK / Surat Tugas:</span>
                      <div className="font-semibold text-slate-900 dark:text-white font-mono">{application.mutation_letter_number || '-'}</div>
                    </div>
                    <div>
                      <span className="text-blue-800/80">Tanggal SK / Penugasan:</span>
                      <div className="font-semibold text-slate-900 dark:text-white">{application.mutation_letter_date || '-'}</div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'location' && (
            <div className="space-y-4">
              {(() => {
                const isCompliant = checkZoningCompliance(application.distance_km, school.zoning_radius_km);
                return (
                  <div
                    className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      isCompliant
                        ? 'bg-emerald-50/80 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-950 dark:text-emerald-200'
                        : 'bg-rose-50/80 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/30 text-rose-950 dark:text-rose-200'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold">
                      <MapPin className={`w-4 h-4 shrink-0 ${isCompliant ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600'}`} />
                      <span>
                        Jarak Rumah ke Madrasah: <strong>{formatDistanceIndonesian(application.distance_km)}</strong> (Batas Maksimal Radius Zonasi: {school.zoning_radius_km} km)
                      </span>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-bold uppercase shrink-0 ${
                        isCompliant
                          ? 'bg-emerald-600 text-white'
                          : 'bg-rose-600 text-white'
                      }`}
                    >
                      {isCompliant ? '✓ Memenuhi Lingkar Zona' : '✕ Di Luar Lingkar Zona'}
                    </span>
                  </div>
                );
              })()}
              <InteractiveLocationPicker
                school={school}
                initialLat={application.latitude}
                initialLng={application.longitude}
                readOnly={true}
              />
            </div>
          )}

          {activeTab === 'docs' && (
            <div className="space-y-3">
              {documents.length > 0 && (
                <div className="flex items-center justify-between bg-emerald-50/70 dark:bg-emerald-500/10 p-3 rounded-xl border border-emerald-200 dark:border-emerald-500/30">
                  <div className="text-xs text-emerald-900 dark:text-emerald-200 font-bold flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                    <span>Total {documents.length} Berkas Persyaratan Terdaftar</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      downloadAllStudentDocuments(documents, student?.name);
                      showAlert(
                        'Mengunduh Seluruh Berkas',
                        `Memulai pengunduhan ${documents.length} berkas calon murid ${student?.name || ''}...`,
                        'success'
                      );
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer shadow-xs"
                    title="Unduh seluruh berkas pendaftar ini langsung ke komputer"
                  >
                    <FolderDown className="w-3.5 h-3.5" />
                    <span>Unduh Semua Berkas</span>
                  </button>
                </div>
              )}

              {documents.length === 0 ? (
                <div className="p-8 text-center text-slate-400 dark:text-white bg-slate-50 dark:bg-[#0e1726] rounded-xl border border-slate-200 dark:border-slate-800/80">
                  Belum ada dokumen yang diunggah oleh calon murid.
                </div>
              ) : (
                documents.map((doc) => {
                  const isImage =
                    doc.file_data_base64?.startsWith('data:image') ||
                    doc.document_type === 'foto' ||
                    /\.(jpg|jpeg|png|webp)$/i.test(doc.file_name);

                  return (
                    <div
                      key={doc.document_id}
                      className="p-4 bg-slate-50 dark:bg-[#0e1726] rounded-xl border border-slate-200 dark:border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="flex items-start gap-3">
                        {isImage && (doc.file_data_base64 || doc.drive_url) ? (
                          <a
                            href={normalizeImageUrl(doc.file_data_base64 || doc.drive_url)}
                            target="_blank"
                            rel="noreferrer"
                            className="w-12 h-12 rounded-lg overflow-hidden border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111c2d] shrink-0 hover:opacity-90 block"
                            title="Klik untuk perbesar gambar"
                          >
                            <img
                              src={normalizeImageUrl(doc.file_data_base64 || doc.drive_url)}
                              alt={doc.document_title}
                              className="w-full h-full object-cover"
                              referrerPolicy="no-referrer"
                            />
                          </a>
                        ) : (
                          <div className="w-10 h-10 rounded-lg bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center font-bold shrink-0">
                            <FileText className="w-5 h-5" />
                          </div>
                        )}
                        <div>
                          <div className="font-bold text-slate-900 dark:text-white text-xs flex items-center gap-2">
                            <span>{doc.document_title}</span>
                            {isImage && (
                              <span className="text-[10px] bg-sky-100 dark:bg-sky-500/15 text-sky-800 dark:text-sky-300 font-bold px-1.5 py-0.5 rounded">
                                Foto / Gambar
                              </span>
                            )}
                          </div>
                          <div className="text-slate-500 dark:text-white text-[11px] mt-0.5">
                            {doc.file_name} ({doc.file_size_kb} KB) • Diunggah:{' '}
                            {new Date(doc.upload_time).toLocaleDateString('id-ID')}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {/* Direct Download Button */}
                        <button
                          type="button"
                          onClick={() => downloadDocumentFile(doc, student?.name)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer shadow-xs"
                          title="Unduh langsung berkas ini ke komputer tanpa buka Google Drive"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Unduh Berkas</span>
                        </button>

                        {doc.file_data_base64 && (
                          <a
                            href={doc.file_data_base64}
                            target="_blank"
                            rel="noreferrer"
                            className="px-3 py-1.5 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-xs font-semibold cursor-pointer"
                          >
                            Preview
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Verification Notes Input */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800/80">
            <label className="block font-bold text-slate-800 dark:text-white mb-1">
              Catatan Verifikasi / Alasan Perbaikan
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contoh: Titik rumah dan dokumen KK valid / Berkas foto KK buram mohon upload ulang..."
              className="w-full px-3.5 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none"
            />
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-5 border-t border-slate-200 dark:border-slate-800/80 bg-slate-50 dark:bg-[#0e1726] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-1 text-xs text-slate-500 dark:text-white">
            <div>
              Status saat ini: <strong className="uppercase text-slate-800 dark:text-white">{application.verification_status}</strong>
            </div>
            <div className="text-emerald-700 dark:text-emerald-400 font-medium">
              Notifikasi email berlogo resmi atas nama madrasah otomatis dikirimkan ke email pendaftar saat status disimpan
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleAction('perlu_perbaikan')}
              disabled={isSubmitting}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-bold text-xs shadow-xs transition-colors"
            >
              <AlertCircle className="w-4 h-4" />
              <span>Perlu Perbaikan</span>
            </button>

            <button
              type="button"
              onClick={() => handleAction('ditolak')}
              disabled={isSubmitting}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold text-xs shadow-xs transition-colors"
            >
              <XCircle className="w-4 h-4" />
              <span>Tolak Berkas</span>
            </button>

            <button
              type="button"
              onClick={() => handleAction('terverifikasi')}
              disabled={isSubmitting}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs shadow-xs transition-colors"
            >
              <CheckCircle className="w-4 h-4" />
              <span>Setujui (Valid / Terverifikasi)</span>
            </button>
          </div>
        </div>
      </div>

      {/* Reset Password Modal Overlay */}
      {showResetPassword && (
        <ResetPasswordModal
          registrationNumber={application.registration_number}
          student={student}
          onClose={() => setShowResetPassword(false)}
        />
      )}
    </div>
  );
};
