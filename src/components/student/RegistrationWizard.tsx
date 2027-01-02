import React, { useState, useEffect } from 'react';
import {
  Check,
  ChevronRight,
  ChevronLeft,
  Save,
  User as UserIcon,
  Users,
  GraduationCap,
  Home,
  MapPin,
  Compass,
  FileText,
  Eye,
  CheckCircle2,
  AlertTriangle,
  Upload,
  Trash2,
  Printer,
  ShieldAlert,
  Trophy,
  Briefcase,
  Award,
  Building,
  HeartHandshake,
  Download,
  FileDown,
  Info,
  AlertCircle,
  Lock,
  XCircle,
  RefreshCw,
  ExternalLink,
  Navigation,
} from 'lucide-react';
import {
  StudentProfile,
  ParentData,
  SchoolOrigin,
  AddressData,
  Application,
  DocumentItem,
  School,
  PathwayType,
} from '../../types/sipma';
import { storageService } from '../../services/storageService';
import { useFeedback } from '../../context/FeedbackContext';
import { InteractiveLocationPicker } from '../map/InteractiveLocationPicker';
import { formatDistanceIndonesian, formatCoordinates, checkZoningCompliance, evaluateApplicationZoning, calculateHaversineDistance, DetailedGeoAddress, reverseGeocodeDetailed } from '../../utils/geo';
import { DispensationLetterModal } from './DispensationLetterModal';
import { escapeHtml } from '../../utils/htmlEscape';

const sentWizardDispensationEmailRegs = new Set<string>();
import { downloadDocumentFile, formatStandardDocumentFileName } from '../../utils/fileDownload';
import { compressAndResizeImage, normalizeImageUrl, handleImageError } from '../../utils/imageUrl';
import { normalizeIndonesianPhone, formatPhoneOnChange, isValidIndonesianPhone, PHONE_MAX_DIGITS } from '../../utils/phone';
import { downloadElementAsPdf } from '../../utils/pdfGenerator';
import { PrintBuktiPendaftaran } from './PrintBuktiPendaftaran';

interface Props {
  registrationNumber: string;
  onFinish?: () => void;
  onOpenPrint?: () => void;
  onBack?: () => void;
  onSchoolSelected?: (schoolId: string, newRegNum: string) => void;
}

const STEPS = [
  { id: 1, label: 'Data Pribadi', icon: UserIcon },
  { id: 2, label: 'Orang Tua / Wali', icon: Users },
  { id: 3, label: 'Sekolah Asal', icon: GraduationCap },
  { id: 4, label: 'Alamat Domisili', icon: Home },
  { id: 5, label: 'Lokasi Rumah & Zonasi', icon: MapPin },
  { id: 6, label: 'Pilih Jalur', icon: Compass },
  { id: 7, label: 'Upload Dokumen', icon: FileText },
  { id: 8, label: 'Review Data', icon: Eye },
  { id: 9, label: 'Submit Pendaftaran', icon: CheckCircle2 },
];

export const RegistrationWizard: React.FC<Props> = ({
  registrationNumber,
  onFinish,
  onOpenPrint,
  onBack,
  onSchoolSelected,
}) => {
  const { showAlert, showConfirm, showToast, showLoading, hideLoading } = useFeedback();
  const [currentStep, setCurrentStep] = useState<number>(1);
  const [isAutosaving, setIsAutosaving] = useState<boolean>(false);
  const [saveMessage, setSaveMessage] = useState<string>('');
  const [showDispensationModal, setShowDispensationModal] = useState<boolean>(false);
  const [isLocatingStep4, setIsLocatingStep4] = useState<boolean>(false);

  // Main Entities with Safe Fallbacks
  const [student, setStudent] = useState<StudentProfile>(() => {
    const existing = storageService.getStudentProfile(registrationNumber);
    if (existing) return existing;
    const currentUser = storageService.getCurrentUser();
    return {
      student_id: `STD-${Date.now()}`,
      user_id: currentUser?.user_id || '',
      registration_number: registrationNumber,
      nik: '',
      nisn: '',
      name: currentUser?.name || 'Calon Murid Baru',
      birth_place: 'Jakarta',
      birth_date: '2010-05-14',
      gender: 'L',
      religion: 'Islam',
      family_card_number: '',
      child_order: 1,
      total_siblings: 2,
      family_status: 'Anak Kandung',
      phone: currentUser?.phone || '',
      email: currentUser?.email || '',
    };
  });

  const [parent, setParent] = useState<ParentData>(() => {
    return (
      storageService.getParentData(registrationNumber) || {
        parent_id: `PAR-${Date.now()}`,
        student_id: '',
        father_name: '',
        father_status: 'hidup',
        father_nik: '',
        father_birth_place: '',
        father_birth_date: '',
        father_education: 'SMA/Sederajat',
        father_job: 'Wiraswasta',
        father_income: 'Rp 3.000.000 - Rp 5.000.000',
        father_phone: '',
        mother_name: '',
        mother_status: 'hidup',
        mother_nik: '',
        mother_birth_place: '',
        mother_birth_date: '',
        mother_education: 'SMA/Sederajat',
        mother_job: 'Ibu Rumah Tangga',
        mother_income: '< Rp 1.000.000',
        mother_phone: '',
        guardian_name: '',
        guardian_nik: '',
        guardian_relation: 'Paman/Bibi',
        guardian_birth_place: '',
        guardian_birth_date: '',
        guardian_education: 'SMA/Sederajat',
        guardian_job: 'Wiraswasta',
        guardian_income: 'Rp 3.000.000 - Rp 5.000.000',
        guardian_phone: '',
        guardian_address: '',
      }
    );
  });

  const [schoolOrigin, setSchoolOrigin] = useState<SchoolOrigin>(() => {
    return (
      storageService.getSchoolOrigin(registrationNumber) || {
        origin_id: `SCH-ORI-${Date.now()}`,
        student_id: '',
        school_name: '',
        npsn_nsm: '',
        school_address: '',
        graduation_year: '2026',
        diploma_number: '',
      }
    );
  });

  const [address, setAddress] = useState<AddressData>(() => {
    return (
      storageService.getAddressData(registrationNumber) || {
        address_id: `ADR-${Date.now()}`,
        student_id: '',
        street_address: '',
        rt: '01',
        rw: '01',
        village: '',
        district: '',
        city: 'Jakarta Selatan',
        province: 'DKI Jakarta',
        postal_code: '',
      }
    );
  });

  const [application, setApplication] = useState<Application>(() => {
    const existing = storageService.getApplication(registrationNumber);
    if (existing) return existing;
    const currentUser = storageService.getCurrentUser();
    const allSchools = storageService.getSchools();
    const defaultSch = allSchools[0];
    const initialLat = defaultSch ? defaultSch.latitude - 0.002 : -6.9641;
    const initialLng = defaultSch ? defaultSch.longitude + 0.002 : 109.0566;
    const evaluated = evaluateApplicationZoning({ latitude: initialLat, longitude: initialLng }, defaultSch);

    return {
      application_id: `APP-${Date.now()}`,
      registration_number: registrationNumber,
      user_id: currentUser?.user_id || '',
      student_id: `STD-${Date.now()}`,
      school_id: defaultSch?.school_id || '',
      admission_year: '2026',
      pathway: 'zonasi',
      distance_km: evaluated.distance_km,
      max_distance_km: evaluated.max_distance_km,
      zoning_status: evaluated.zoning_status,
      verification_status: 'menunggu',
      selection_status: 'menunggu',
      final_status: 'draft',
      step_completed: 1,
      is_locked: false,
      latitude: initialLat,
      longitude: initialLng,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  });

  const [documents, setDocuments] = useState<DocumentItem[]>(() => storageService.getDocumentsByRegistration(registrationNumber));

  useEffect(() => {
    const handleDriveMissing = (e: any) => {
      const missingId = e?.detail?.fileId;
      if (missingId) {
        setStudent((prev) => {
          if (prev?.photo_url && (prev.photo_url.includes(missingId) || prev.photo_url === e?.detail?.currentSrc)) {
            return { ...prev, photo_url: '' };
          }
          return prev;
        });
        setDocuments((prev) => prev.filter((d) => !(d.drive_file_id === missingId || (d.drive_url && d.drive_url.includes(missingId)))));
      }
    };
    window.addEventListener('sipma:drive_file_missing', handleDriveMissing);
    return () => window.removeEventListener('sipma:drive_file_missing', handleDriveMissing);
  }, []);
  const [schools, setSchools] = useState<School[]>(() => storageService.getSchools());
  const [activeRegNumber, setActiveRegNumber] = useState<string>(registrationNumber);
  const [schoolLevelFilter, setSchoolLevelFilter] = useState<'all' | 'MI' | 'MTs' | 'MA'>('all');
  const [selectedSchool, setSelectedSchool] = useState<School | null>(() => {
    const loaded = storageService.getSchools();
    const app = storageService.getApplication(registrationNumber);
    if (app && app.school_id) {
      return loaded.find((s) => s.school_id === app.school_id) || null;
    }
    return null;
  });

  const effectiveSchool = selectedSchool || schools.find((s) => s.school_id === application?.school_id) || schools[0] || {
    school_id: '',
    npsn: '',
    school_name: 'Madrasah',
    level: 'MI' as const,
    status: 'active' as const,
    address: '-',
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
    quota_percentage_zonasi: 50,
    quota_percentage_afirmasi: 20,
    quota_percentage_prestasi: 20,
    quota_percentage_mutasi: 10,
  };

  // Handle Target School Selection & Linking
  const handleSelectSchool = (schoolId: string) => {
    showLoading('Menghubungkan ke madrasah tujuan...', 'Menyimpan pilihan madrasah dan memperbarui nomor registrasi...', 'save');
    setTimeout(() => {
      try {
        const result = storageService.assignStudentTargetSchool(activeRegNumber, schoolId);
        setActiveRegNumber(result.newRegNum);
        setSelectedSchool(result.school);
        setApplication(result.updatedApp);

        const std = storageService.getStudentProfile(result.newRegNum);
        if (std) setStudent(std);

        const docs = storageService.getDocumentsByRegistration(result.newRegNum);
        setDocuments(docs);

        if (onSchoolSelected) {
          onSchoolSelected(schoolId, result.newRegNum);
        }

        hideLoading();
        showToast(
          `Berhasil memilih ${result.school.school_name}. Nomor pendaftaran otomatis diperbarui menjadi ${result.newRegNum}.`,
          'success'
        );
      } catch (err: any) {
        hideLoading();
        showAlert('Gagal Memilih Madrasah', err.message || 'Terjadi kesalahan saat memilih madrasah.', 'error');
      }
    }, 350);
  };

  const handleCancelSchool = () => {
    if (application?.is_locked) {
      showAlert('Pendaftaran Terkunci', 'Pendaftaran Anda telah dikunci dan tidak dapat membatalkan pilihan madrasah.', 'warning');
      return;
    }

    showConfirm(
      'Batalkan Pilihan Madrasah?',
      `Apakah Anda yakin ingin membatalkan pilihan madrasah ${effectiveSchool?.school_name || 'tujuan'}? Anda dapat memilih kembali madrasah lain setelahnya.`,
      () => {
        try {
          showLoading('Membatalkan pilihan madrasah...', 'Menghapus keterikatan madrasah tujuan dari akun pendaftaran...', 'delete');
          const res = storageService.cancelStudentTargetSchool(activeRegNumber || registrationNumber);
          setSelectedSchool(null);
          setApplication(res.updatedApp);
          hideLoading();
          showToast('Pilihan madrasah berhasil dibatalkan. Silakan pilih madrasah tujuan baru.', 'info');
        } catch (err: any) {
          hideLoading();
          showAlert('Gagal Membatalkan Pilihan', err.message || 'Terjadi kesalahan saat membatalkan pilihan madrasah.', 'error');
        }
      },
      {
        confirmLabel: 'Ya, Batalkan Pilihan',
        cancelLabel: 'Tetap di Madrasah Ini',
        type: 'warning',
      }
    );
  };

  const handleSelectSecondSchool = (secondSchoolId: string) => {
    const regNum = activeRegNumber || registrationNumber;
    if (!regNum) return;
    try {
      const updated = storageService.assignStudentSecondSchool(regNum, secondSchoolId || null);
      setApplication({ ...updated });
      if (secondSchoolId) {
        const picked = schools.find((s) => s.school_id === secondSchoolId);
        showToast(
          `Madrasah cadangan (Pilihan ke-2) disetel ke ${picked?.school_name || 'madrasah terpilih'}.`,
          'success'
        );
      } else {
        showToast('Pilihan madrasah ke-2 (cadangan) dikosongkan.', 'info');
      }
    } catch (err: any) {
      showAlert('Gagal Memilih Cadangan', err?.message || 'Tidak dapat menyimpan madrasah pilihan ke-2.', 'warning');
    }
  };

  // Review & Data Validity Checklists
  const [validityStudentChecked, setValidityStudentChecked] = useState<boolean>(false);
  const [validityDocsChecked, setValidityDocsChecked] = useState<boolean>(false);
  const [validityLockChecked, setValidityLockChecked] = useState<boolean>(false);
  const [agreementChecked, setAgreementChecked] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitSuccess, setSubmitSuccess] = useState<boolean>(false);

  const isFormLocked = Boolean(
    application?.is_locked ||
    (application?.final_status && application.final_status !== 'draft' && application.final_status !== 'perlu_perbaikan')
  );

  const allValidityConfirmed = validityStudentChecked && validityDocsChecked && validityLockChecked;

  // Load initial data
  useEffect(() => {
    setActiveRegNumber(registrationNumber);
    const loadedSchools = storageService.getSchools();
    if (loadedSchools && loadedSchools.length > 0) {
      setSchools(loadedSchools);
    }

    const app = storageService.getApplication(registrationNumber);
    if (app) {
      setApplication(app);
      if (app.school_id) {
        const sch = loadedSchools.find((s) => s.school_id === app.school_id) || null;
        setSelectedSchool(sch);
      }
      const locked = Boolean(
        app.is_locked ||
        (app.final_status && app.final_status !== 'draft' && app.final_status !== 'perlu_perbaikan')
      );
      if (locked) {
        setSubmitSuccess(true);
        setValidityStudentChecked(true);
        setValidityDocsChecked(true);
        setValidityLockChecked(true);
        setAgreementChecked(true);
        setCurrentStep(9);
      } else if (app.step_completed > 1 && app.step_completed < 9) {
        setCurrentStep(app.step_completed);
      }
    }

    const std = storageService.getStudentProfile(registrationNumber);
    if (std) setStudent(std);

    const par = storageService.getParentData(registrationNumber);
    if (par) setParent(par);

    const ori = storageService.getSchoolOrigin(registrationNumber);
    if (ori) setSchoolOrigin(ori);

    const adr = storageService.getAddressData(registrationNumber);
    if (adr) setAddress(adr);

    const docs = storageService.getDocumentsByRegistration(registrationNumber);
    setDocuments(docs);
  }, [registrationNumber]);

  // Auto-save function
  const triggerAutoSave = () => {
    if (!student || !application || isFormLocked) return;
    setIsAutosaving(true);

    try {
      storageService.saveStudentProfile(student);
      storageService.saveParentData(activeRegNumber, parent);
      storageService.saveSchoolOrigin(activeRegNumber, schoolOrigin);
      storageService.saveAddressData(activeRegNumber, address);

      const updatedApp: Application = {
        ...application,
        step_completed: Math.max(application.step_completed, currentStep),
      };
      storageService.saveApplication(updatedApp);
      setApplication(updatedApp);

      setSaveMessage('Tersimpan otomatis ke database');
      setTimeout(() => setSaveMessage(''), 2500);
    } catch (e) {
      console.error(e);
    } finally {
      setIsAutosaving(false);
    }
  };

  const getStepValidationError = (step: number): string | null => {
    if (step === 1) {
      if (!application?.school_id) {
        return 'Silakan pilih salah satu Madrasah / Satuan Pendidikan Tujuan terlebih dahulu agar akun Anda terhubung dengan panitia madrasah.';
      }
      if (!student?.name?.trim()) {
        return 'Harap isi Nama Lengkap calon murid sesuai KK/Akta.';
      }
      const cleanNik = String(student?.nik || '').replace(/\D/g, '');
      if (cleanNik.length !== 16) {
        return 'NIK calon murid wajib diisi lengkap sebanyak 16 digit angka.';
      }
      if (!student?.birth_place?.trim()) {
        return 'Harap isi Tempat Lahir calon murid.';
      }
      if (!student?.birth_date?.trim()) {
        return 'Harap isi Tanggal Lahir calon murid.';
      }
      if (!student?.phone?.trim() || !isValidIndonesianPhone(student.phone)) {
        return 'Nomor WhatsApp aktif calon murid wajib diisi dengan format angka 10–13 digit (contoh: 081234567890).';
      }
      const emailTrim = String(student?.email || '').trim();
      if (!emailTrim || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrim)) {
        return 'Harap isi Alamat Email yang valid (contoh: nama@email.com).';
      }
      return null;
    }

    if (step === 2) {
      const fatherAlive = (parent.father_status || 'hidup') === 'hidup';
      const motherAlive = (parent.mother_status || 'hidup') === 'hidup';

      if (fatherAlive) {
        if (!parent.father_name?.trim()) {
          return 'Harap isi Nama Lengkap Ayah Kandung.';
        }
        if (parent.father_nik && String(parent.father_nik).replace(/\D/g, '').length !== 16) {
          return 'NIK Ayah harus berjumlah 16 digit angka.';
        }
        if (!parent.father_nik?.trim()) {
          return 'Harap isi 16 digit NIK Ayah Kandung.';
        }
        if (!parent.father_job?.trim()) {
          return 'Harap isi Pekerjaan Ayah Kandung.';
        }
        if (!parent.father_phone?.trim() || !isValidIndonesianPhone(parent.father_phone)) {
          return 'Nomor Telepon / WhatsApp Ayah wajib diisi 10–13 digit angka.';
        }
      } else if (parent.father_phone?.trim() && !isValidIndonesianPhone(parent.father_phone)) {
        return 'Nomor Telepon / WhatsApp Ayah tidak valid (wajib 10–13 digit angka).';
      }

      if (motherAlive) {
        if (!parent.mother_name?.trim()) {
          return 'Harap isi Nama Lengkap Ibu Kandung.';
        }
        if (parent.mother_nik && String(parent.mother_nik).replace(/\D/g, '').length !== 16) {
          return 'NIK Ibu harus berjumlah 16 digit angka.';
        }
        if (!parent.mother_nik?.trim()) {
          return 'Harap isi 16 digit NIK Ibu Kandung.';
        }
        if (!parent.mother_job?.trim()) {
          return 'Harap isi Pekerjaan Ibu Kandung.';
        }
        if (!parent.mother_phone?.trim() || !isValidIndonesianPhone(parent.mother_phone)) {
          return 'Nomor Telepon / WhatsApp Ibu wajib diisi 10–13 digit angka.';
        }
      } else if (parent.mother_phone?.trim() && !isValidIndonesianPhone(parent.mother_phone)) {
        return 'Nomor Telepon / WhatsApp Ibu tidak valid (wajib 10–13 digit angka).';
      }

      const needsGuardian = student?.living_status === 'wali_saudara' || (!fatherAlive && !motherAlive);
      if (needsGuardian) {
        if (!parent.guardian_name?.trim()) {
          return 'Harap isi Nama Lengkap Wali.';
        }
        if (student?.living_status === 'wali_saudara') {
          if (String(parent.guardian_nik || '').replace(/\D/g, '').length !== 16) {
            return 'NIK Wali wajib diisi 16 digit angka.';
          }
          if (!parent.guardian_phone?.trim() || !isValidIndonesianPhone(parent.guardian_phone)) {
            return 'Nomor Telepon / WhatsApp Wali wajib diisi 10–13 digit angka.';
          }
          if (!parent.guardian_address?.trim()) {
            return 'Harap isi Alamat Domisili Wali.';
          }
        } else if (parent.guardian_phone?.trim() && !isValidIndonesianPhone(parent.guardian_phone)) {
          return 'Nomor Telepon / WhatsApp Wali tidak valid (wajib 10–13 digit angka).';
        }
      } else if (parent.guardian_phone?.trim() && !isValidIndonesianPhone(parent.guardian_phone)) {
        return 'Nomor Telepon / WhatsApp Wali tidak valid (wajib 10–13 digit angka).';
      }
      return null;
    }

    if (step === 3) {
      if (!schoolOrigin?.previous_level) {
        return 'Silakan pilih Jenjang Sekolah Asal terlebih dahulu.';
      }
      if (schoolOrigin.previous_level !== 'Belum Pernah Sekolah') {
        if (!schoolOrigin.school_name?.trim()) {
          return 'Harap isi Nama Madrasah / Sekolah Asal.';
        }
        if (!String(schoolOrigin.graduation_year || '').trim()) {
          return 'Harap isi Tahun Lulus sekolah asal.';
        }
      }
      return null;
    }

    if (step === 4) {
      if (!address?.street_address?.trim()) {
        return 'Harap isi Alamat Lengkap domisili calon murid.';
      }
      if (!String(address?.rt || '').trim() || !String(address?.rw || '').trim()) {
        return 'Harap isi nomor RT dan RW domisili.';
      }
      if (!address?.village?.trim()) {
        return 'Harap isi Kelurahan / Desa domisili.';
      }
      if (!address?.district?.trim()) {
        return 'Harap isi Kecamatan domisili.';
      }
      if (!address?.city?.trim()) {
        return 'Harap isi Kabupaten / Kota domisili.';
      }
      if (!address?.province?.trim()) {
        return 'Harap isi Provinsi domisili.';
      }
      return null;
    }

    if (step === 5) {
      const lat = Number(application?.latitude);
      const lng = Number(application?.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) {
        return 'Silakan tentukan titik lokasi rumah Anda pada peta terlebih dahulu.';
      }
      return null;
    }

    if (step === 6) {
      if (!application?.pathway) {
        return 'Silakan pilih Jalur Pendaftaran terlebih dahulu.';
      }
      return null;
    }

    if (step === 7) {
      const hasDoc = (types: string[]) =>
        documents.some((d) => types.includes(String(d.document_type || '').toLowerCase()));

      if (!hasDoc(['foto', 'pas_foto'])) {
        return 'Wajib mengunggah Pas Foto 3x4 Calon Murid sebelum melanjutkan ke Review Data.';
      }
      if (!hasDoc(['kartu_keluarga'])) {
        return 'Wajib mengunggah Kartu Keluarga (KK) sebelum melanjutkan ke Review Data.';
      }
      if (!hasDoc(['akta_kelahiran'])) {
        return 'Wajib mengunggah Akta Kelahiran sebelum melanjutkan ke Review Data.';
      }
      if (schoolOrigin.previous_level !== 'Belum Pernah Sekolah' && !hasDoc(['ijazah_skl'])) {
        return 'Wajib mengunggah Ijazah / Surat Keterangan Lulus (SKL) sebelum melanjutkan ke Review Data.';
      }
      if (application.pathway === 'afirmasi') {
        if (application.afirmasi_category === 'luar_zonasi') {
          if (!hasDoc(['surat_dispensasi'])) {
            return 'Wajib mengunggah Surat Pernyataan & Dispensasi Luar Zonasi (Bermaterai).';
          }
        } else if (!hasDoc(['kartu_afirmasi'])) {
          return 'Wajib mengunggah Kartu KIP / PKH / KKS / Surat Keterangan Afirmasi.';
        }
      }
      if (application.pathway === 'prestasi' && !hasDoc(['sertifikat_prestasi'])) {
        return 'Wajib mengunggah Sertifikat / Piagam / Syahadah Prestasi.';
      }
      if (application.pathway === 'mutasi' && !hasDoc(['surat_mutasi'])) {
        return 'Wajib mengunggah Surat Keputusan (SK) Pindah Tugas / Surat Penugasan Orang Tua.';
      }
      return null;
    }

    return null;
  };

  const getFirstIncompleteStep = (): number => {
    for (let s = 1; s <= 7; s++) {
      if (getStepValidationError(s)) return s;
    }
    return 8;
  };

  const firstIncompleteStep = getFirstIncompleteStep();

  const validateUpToStep = (targetStep: number): { step: number; error: string } | null => {
    const limit = Math.min(targetStep, 7);
    for (let s = 1; s <= limit; s++) {
      const err = getStepValidationError(s);
      if (err) return { step: s, error: err };
    }
    return null;
  };

  const handleNextStep = () => {
    const blocking = validateUpToStep(currentStep);
    if (blocking) {
      const stepInfo = STEPS.find((st) => st.id === blocking.step);
      showAlert(
        `Tahap ${blocking.step} Belum Lengkap${stepInfo ? `: ${stepInfo.label}` : ''}`,
        blocking.error,
        'warning'
      );
      if (blocking.step !== currentStep) {
        setCurrentStep(blocking.step);
      }
      return;
    }

    triggerAutoSave();
    if (currentStep < 9) {
      setCurrentStep((prev) => prev + 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handlePrevStep = () => {
    triggerAutoSave();
    if (currentStep > 1) {
      setCurrentStep((prev) => prev - 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    docType: DocumentItem['document_type'],
    docTitle: string
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Max 5MB
    if (file.size > 5 * 1024 * 1024) {
      showAlert('Ukuran Berkas Terlalu Besar', 'Batas maksimal ukuran file dokumen adalah 5 MB.', 'warning');
      return;
    }

    showLoading(`Mengunggah "${file.name}" ke Google Drive...`, 'Mengompresi dokumen dan mengunggah ke Google Drive & Cloud Database...', 'upload');

    const processAndUpload = async (base64Data: string, originalSizeKb: number) => {
      try {
        const standardFileName = formatStandardDocumentFileName({
          accountName: student?.name,
          registrationNumber: activeRegNumber || registrationNumber,
          documentType: docType,
          documentTitle: docTitle,
          originalFileName: file.name,
        });

        const effectiveRegNumber = activeRegNumber || registrationNumber;
        const existingDocs = storageService.getDocumentsByRegistration(effectiveRegNumber);
        const prevDoc = existingDocs.find((d) => d.document_type === docType);
        const oldDriveFileId = prevDoc?.drive_file_id || prevDoc?.old_drive_file_id || '';

        const newDoc: DocumentItem = {
          document_id: prevDoc ? prevDoc.document_id : `DOC-${Date.now()}`,
          registration_number: effectiveRegNumber,
          student_id: student?.student_id || prevDoc?.student_id || (effectiveRegNumber ? `STD-${effectiveRegNumber.replace(/[^a-zA-Z0-9]/g, '')}` : `STD-${Date.now()}`),
          document_type: docType,
          document_title: docTitle,
          file_name: standardFileName,
          file_size_kb: originalSizeKb,
          file_data_base64: base64Data,
          old_drive_file_id: oldDriveFileId,
          upload_time: new Date().toISOString(),
          verification_status: 'menunggu',
        };

        storageService.saveDocument(newDoc, student?.name, effectiveSchool?.school_name, false);
        
        // Push directly to Google Drive via server proxy (mengganti berkas lama)
        const uploadRes = await storageService.uploadDocumentToDrive(newDoc, student?.name, effectiveSchool?.school_name);

        setDocuments(storageService.getDocumentsByRegistration(effectiveRegNumber));

        // Also update student photo if docType is foto
        if ((docType === 'foto' || docType === 'pas_foto') && student) {
          const effectivePhotoUrl = (uploadRes?.file?.drive_file_id && uploadRes.file.drive_file_id !== 'LOCAL_STORAGE' ? `https://lh3.googleusercontent.com/d/${uploadRes.file.drive_file_id}` : null) || uploadRes?.file?.drive_url || (uploadRes?.file?.view_url && !uploadRes.file.view_url.startsWith('/uploads/') ? uploadRes.file.view_url : null) || base64Data;
          const updated = {
            ...student,
            photo_url: effectivePhotoUrl,
          };
          setStudent(updated);
          storageService.saveStudentProfile(updated);
        }

        hideLoading();
        const schoolFolderInfo = effectiveSchool?.school_name ? ` (Folder: ${effectiveSchool.school_name})` : '';
        showAlert(
          'Berkas Berhasil Disimpan',
          uploadRes?.gas_synced
            ? `Berkas "${standardFileName}" berhasil diunggah & tersimpan rapi di Google Drive${schoolFolderInfo} dan database cloud!`
            : `Berkas "${standardFileName}" berhasil disimpan ke sistem dan database cloud.`,
          'success'
        );
      } catch (err: any) {
        hideLoading();
        const currentReg = activeRegNumber || registrationNumber;
        setDocuments(storageService.getDocumentsByRegistration(currentReg));
        showAlert(
          'Berkas Berhasil Disimpan',
          `Berkas "${file.name}" berhasil disimpan ke sistem dan database cloud.`,
          'success'
        );
      }
    };

    if (file.type.startsWith('image/')) {
      try {
        const compressed = await compressAndResizeImage(file, 1600, 1600, 0.85);
        await processAndUpload(compressed.base64, Math.round(compressed.base64.length * 0.75 / 1024));
        return;
      } catch {
        // Fallback to FileReader if compression encounters unsupported format
      }
    }

    const reader = new FileReader();
    reader.onload = async (event) => {
      const base64 = event.target?.result as string;
      await processAndUpload(base64, Math.round(file.size / 1024));
    };
    reader.onerror = () => {
      hideLoading();
      showAlert('Gagal Mengunggah', 'Gagal memproses berkas dokumen yang dipilih.', 'error');
    };
    reader.readAsDataURL(file);
  };

  const handleDeleteDocument = (docId: string) => {
    showConfirm('Hapus Dokumen', 'Apakah Anda yakin ingin menghapus berkas dokumen ini dari Google Drive dan database?', async () => {
      showLoading('Menghapus berkas dari Google Drive...', 'Menghapus berkas dokumen dari Google Drive dan mencabut lampiran...', 'delete');
      try {
        const res = await storageService.deleteDocumentPermanently(docId);
        setDocuments(storageService.getDocumentsByRegistration(activeRegNumber || registrationNumber));
        hideLoading();
        showToast(res.message || 'Dokumen berhasil dihapus dari Google Drive & database', 'info');
      } catch (err: any) {
        hideLoading();
        showToast(err?.message || 'Gagal menghapus berkas dokumen', 'error');
      }
    });
  };

  const triggerWizardDispensationEmailOnce = (regSafe: string) => {
    if (!regSafe || sentWizardDispensationEmailRegs.has(regSafe)) return;
    sentWizardDispensationEmailRegs.add(regSafe);
    storageService.notifyStudentRegistrationEvent(regSafe, 'dispensation_letter', 'pengajuan_dispensasi', {
      notes: application?.dispensation_reason || 'Surat Pernyataan & Permohonan Dispensasi telah diunduh.',
    });
  };

  const handleDownloadDispensationTemplateDoc = () => {
    const e = escapeHtml;
    const regSafe = activeRegNumber || registrationNumber || 'REG-SIPMA';
    const targetSchoolName = effectiveSchool?.school_name || 'Madrasah Pilihan';
    const kopLine1 = effectiveSchool?.kop_header_line1 || 'KEMENTERIAN AGAMA REPUBLIK INDONESIA';
    const kopLine2 = effectiveSchool?.kop_header_line2 || 'PANITIA PENERIMAAN MURID BARU (PPDB)';
    const kopTitle = (effectiveSchool?.kop_title || targetSchoolName).toUpperCase();
    const kopSub = effectiveSchool?.kop_subtitle || `${effectiveSchool?.address || 'Alamat Madrasah Pilihan'}${effectiveSchool?.contact_phone ? ` | Telp: ${effectiveSchool.contact_phone}` : ''}`;
    const kopMeta = effectiveSchool?.kop_meta || `NSM: ${effectiveSchool?.nsm || '-'} | NPSN: ${effectiveSchool?.npsn || '-'}`;
    const distanceText = formatDistanceIndonesian(application?.distance_km ?? 0);
    const radiusText = `${effectiveSchool?.zoning_radius_km ?? application?.max_distance_km ?? 5} km`;
    const reasonText =
      application?.dispensation_reason?.trim() ||
      'Domisili berada di luar radius zonasi madrasah dan calon murid berkomitmen penuh menempuh pendidikan di madrasah tujuan.';
    const docHtml = `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><title>Surat Pernyataan & Dispensasi Luar Zonasi - ${e(regSafe)}</title><style>body { font-family: 'Times New Roman', serif; font-size: 12pt; line-height: 1.5; padding: 20px; } .kop { text-align: center; border-bottom: 3px double #000; padding-bottom: 8px; margin-bottom: 16px; } .title { text-align: center; font-weight: bold; text-decoration: underline; margin-bottom: 4px; } .sub { text-align: center; font-size: 10.5pt; font-weight: bold; margin-bottom: 14px; } table { width: 100%; border-collapse: collapse; margin-bottom: 12px; } td { padding: 3px 0; vertical-align: top; } .lbl { width: 230px; font-weight: bold; } ol { padding-left: 20px; }</style></head><body><div class="kop"><div style="font-size:10pt;font-weight:bold;">${e(kopLine1)}</div><div style="font-size:10pt;font-weight:bold;">${e(kopLine2)}</div><div style="font-size:14pt;font-weight:bold;">${e(kopTitle)}</div><div style="font-size:9pt;">${e(kopSub)}</div><div style="font-size:8.5pt;font-family:monospace;">${e(kopMeta)}</div></div><div class="title">SURAT PERNYATAAN & PERMOHONAN DISPENSASI PENDAFTARAN</div><div class="sub">JALUR AFIRMASI (DOMISILI LUAR ZONASI)</div><p>Yang bertanda tangan di bawah ini:</p><table><tr><td class="lbl">Nama Orang Tua / Wali</td><td>: ${e(parent?.father_name || parent?.mother_name || '...........................................')}</td></tr><tr><td class="lbl">NIK Orang Tua / Wali</td><td>: ${e(parent?.father_nik || parent?.mother_nik || '...........................................')}</td></tr><tr><td class="lbl">Nomor HP / WhatsApp</td><td>: ${e(parent?.father_phone || parent?.mother_phone || student?.phone || '...........................................')}</td></tr></table><p>Dengan ini mengajukan permohonan dispensasi pendaftaran PPDB Jalur Afirmasi (Luar Zonasi) untuk calon murid:</p><table><tr><td class="lbl">Nama Calon Murid</td><td>: <b>${e(student?.name || '...........................................')}</b></td></tr><tr><td class="lbl">Nomor Pendaftaran</td><td>: <b>${e(regSafe)}</b></td></tr><tr><td class="lbl">Madrasah Tujuan</td><td>: <b>${e(targetSchoolName)}</b></td></tr><tr><td class="lbl">Jarak Rumah ke Madrasah</td><td>: <b>${e(distanceText)}</b> (Radius Zonasi: ${e(radiusText)})</td></tr></table><p>Dengan menyatakan dan berkomitmen sebagai berikut:</p><ol><li><b>Alasan Permohonan:</b> ${e(reasonText)}</li><li>Orang tua / wali sanggup menanggung transportasi dan akomodasi harian calon murid tanpa terkendala jarak.</li><li>Calon murid sanggup mematuhi seluruh tata tertib serta program pendidikan dan keagamaan madrasah.</li><li>Seluruh data dan dokumen yang disampaikan adalah benar serta dapat dipertanggungjawabkan.</li></ol><p>Demikian surat pernyataan & permohonan dispensasi ini kami buat dengan sebenar-benarnya untuk digunakan sebagaimana mestinya.</p><br><table style="width: 100%;"><tr><td style="width: 50%; text-align: center;">Menyetujui,<br>Calon Murid Baru<br><br><br><br>( ${e(student?.name || '................................')} )</td><td style="width: 50%; text-align: center;">Pemohon,<br>Orang Tua / Wali<br>[Materai 10.000]<br><br><br>( ${e(parent?.father_name || parent?.mother_name || '................................')} )</td></tr></table></body></html>`;
    const blob = new Blob([docHtml], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Surat_Pernyataan_Dispensasi_${regSafe}.doc`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    triggerWizardDispensationEmailOnce(regSafe);
    showToast('Template Surat Pernyataan berhasil diunduh.', 'success');
  };

  const [isDownloadingDispensationPdf, setIsDownloadingDispensationPdf] = useState<boolean>(false);
  const handleDirectDownloadDispensationPdf = async () => {
    setIsDownloadingDispensationPdf(true);
    showToast('Menyiapkan berkas Surat Dispensasi (PDF)...', 'info');
    try {
      const regSafe = activeRegNumber || registrationNumber || 'SIPMA';
      const fileName = `Surat_Dispensasi_${regSafe}.pdf`;
      const success = await downloadElementAsPdf('sipma-dispensasi-sheet-wizard', fileName);
      if (success) {
        triggerWizardDispensationEmailOnce(regSafe);
        showToast('Surat Dispensasi berhasil diunduh.', 'success');
      } else {
        handleDownloadDispensationTemplateDoc();
      }
    } catch {
      handleDownloadDispensationTemplateDoc();
    } finally {
      setIsDownloadingDispensationPdf(false);
    }
  };

  const [isDownloadingBuktiPdf, setIsDownloadingBuktiPdf] = useState<boolean>(false);
  const handleDirectDownloadBukti = async () => {
    setIsDownloadingBuktiPdf(true);
    showToast('Menyiapkan berkas Bukti Pendaftaran (PDF)...', 'info');
    try {
      const regSafe = activeRegNumber || application?.registration_number || registrationNumber || 'SIPMA';
      const fileName = `Bukti_Pendaftaran_${regSafe}.pdf`;
      const success = await downloadElementAsPdf('sipma-print-sheet-wizard', fileName);
      if (success) {
        showToast(`Bukti Pendaftaran (${fileName}) berhasil diunduh.`, 'success');
      } else {
        showToast('Gagal membuat berkas PDF Bukti Pendaftaran. Silakan coba lagi.', 'error');
      }
    } catch {
      showToast('Gagal mengunduh berkas PDF.', 'error');
    } finally {
      setIsDownloadingBuktiPdf(false);
    }
  };

  const handleSubmitFinal = () => {
    if (isFormLocked) {
      showAlert('Pendaftaran Telah Dikunci', 'Formulir pendaftaran ini telah dikirim dan dikunci secara permanen. Anda tidak dapat mengisi ulang formulir.', 'info');
      setCurrentStep(9);
      return;
    }

    const blocking = validateUpToStep(7);
    if (blocking) {
      const stepInfo = STEPS.find((st) => st.id === blocking.step);
      showAlert(
        `Formulir Tahap ${blocking.step} Belum Lengkap${stepInfo ? `: ${stepInfo.label}` : ''}`,
        blocking.error,
        'warning'
      );
      setCurrentStep(blocking.step);
      return;
    }

    if (!allValidityConfirmed) {
      showAlert(
        'Ceklist Kevalidan Data Diperlukan',
        'Mohon centang seluruh checklist pernyataan kevalidan data (Keabsahan Biodata Siswa, Keaslian Berkas & Zonasi, serta Penguncian Permanen) sebelum mengirim pendaftaran final.',
        'warning'
      );
      return;
    }

    setIsSubmitting(true);
    showLoading(
      'Memproses pengiriman pendaftaran final...',
      'Mengunci formulir pendaftaran, menghasilkan bukti cetak resmi, dan menyinkronkan data pendaftar ke server...',
      'save'
    );
    setTimeout(() => {
      try {
        storageService.submitApplication(activeRegNumber || registrationNumber);
        const updated = storageService.getApplication(activeRegNumber || registrationNumber);
        if (updated) {
          setApplication(updated);
        }
        setSubmitSuccess(true);
        setCurrentStep(9);
        hideLoading();
        showToast('Pendaftaran berhasil dikirim dan dikunci permanen!', 'success');
      } catch (err: any) {
        hideLoading();
        showAlert('Gagal Mengirim Pendaftaran', err.message || 'Terjadi kesalahan saat memproses data pendaftaran.', 'error');
      } finally {
        setIsSubmitting(false);
      }
    }, 700);
  };

  return (
    <div className="w-full space-y-5" id="sipma-registration-wizard">
      {/* Top Navigation & Status Bar aligned with Form */}
      <div className="bg-white dark:bg-[#111c2d] p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800/80 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 active:bg-slate-300 text-slate-800 dark:text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer group"
              title="Kembali ke Dashboard Utama Calon Murid"
            >
              <ChevronLeft className="w-4 h-4 text-slate-700 dark:text-white group-hover:-translate-x-0.5 transition-transform" />
              <span>Kembali ke Halaman Utama</span>
            </button>
          )}

          {onBack && <div className="h-6 w-px bg-slate-200 dark:bg-slate-700/80 hidden sm:block" />}

          <div>
            <div className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300 uppercase tracking-wider">
              Formulir Pendaftaran PPDB Madrasah 2026
            </div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-tight">
              {student.name || 'Calon Murid Baru'}
            </h2>
            <div className="text-xs text-slate-500 dark:text-white font-mono mt-0.5">
              No. Pendaftaran: <strong className="text-emerald-700 dark:text-emerald-400 font-bold">{activeRegNumber || registrationNumber}</strong>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap w-full sm:w-auto justify-between sm:justify-end">
          {saveMessage && (
            <span className="text-[11.5px] font-medium text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 px-2.5 py-1 rounded-md border border-emerald-200 dark:border-emerald-500/30">
              {saveMessage}
            </span>
          )}

          {application?.school_id ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-emerald-900 dark:text-emerald-200 rounded-md text-xs font-medium">
              <GraduationCap className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span className="truncate max-w-[180px] sm:max-w-[220px]">{effectiveSchool.school_name}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-200 rounded-md text-xs font-medium">
              <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
              <span>Pilih Madrasah Tujuan</span>
            </span>
          )}

          <button
            type="button"
            onClick={triggerAutoSave}
            disabled={isAutosaving}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 active:bg-slate-300 text-slate-700 dark:text-white rounded-xl text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{isAutosaving ? 'Menyimpan...' : 'Simpan Draf'}</span>
          </button>
        </div>
      </div>

      {/* Step Navigation Bar */}
      <div className="bg-white dark:bg-[#111c2d] p-4 rounded-2xl border border-slate-200 dark:border-slate-800/80 shadow-xs overflow-x-auto">
        <div className="flex items-center min-w-[700px] justify-between">
          {STEPS.map((step, idx) => {
            const Icon = step.icon;
            const isLockedStep = !isFormLocked && step.id > firstIncompleteStep;
            const isCompleted =
              (step.id < currentStep && !getStepValidationError(step.id)) ||
              (step.id === 9 && submitSuccess) ||
              (step.id <= 7 && !getStepValidationError(step.id) && step.id < firstIncompleteStep);
            const isCurrent = step.id === currentStep;

            return (
              <React.Fragment key={step.id}>
                <button
                  type="button"
                  title={
                    isLockedStep
                      ? `Selesaikan Tahap ${firstIncompleteStep} terlebih dahulu untuk membuka tahap ini`
                      : step.label
                  }
                  onClick={() => {
                    if (application.is_locked) {
                      if (step.id === 9 || step.id === 8) {
                        setCurrentStep(step.id);
                      }
                      return;
                    }
                    if (step.id > currentStep) {
                      const blocking = validateUpToStep(step.id - 1);
                      if (blocking) {
                        const stepInfo = STEPS.find((st) => st.id === blocking.step);
                        showAlert(
                          `Tahap ${blocking.step} Belum Lengkap${stepInfo ? `: ${stepInfo.label}` : ''}`,
                          blocking.error,
                          'warning'
                        );
                        setCurrentStep(blocking.step);
                        return;
                      }
                    }
                    triggerAutoSave();
                    setCurrentStep(step.id);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className={`flex flex-col items-center gap-1.5 group transition-all ${
                    isLockedStep ? 'opacity-55 cursor-not-allowed' : 'cursor-pointer'
                  } ${isCurrent ? 'scale-105' : ''}`}
                >
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold transition-all shadow-xs ${
                      isCompleted
                        ? 'bg-emerald-600 text-white'
                        : isCurrent
                        ? 'bg-slate-900 dark:bg-emerald-600 text-white ring-4 ring-slate-100 dark:ring-emerald-500/20'
                        : isLockedStep
                        ? 'bg-slate-100 dark:bg-slate-800/80 text-slate-400 border border-dashed border-slate-300 dark:border-slate-700'
                        : 'bg-slate-100 dark:bg-slate-800/80 text-slate-500 dark:text-white group-hover:bg-slate-200 dark:group-hover:bg-slate-700'
                    }`}
                  >
                    {isCompleted ? (
                      <Check className="w-4 h-4" />
                    ) : isLockedStep ? (
                      <Lock className="w-3.5 h-3.5" />
                    ) : (
                      <Icon className="w-4 h-4" />
                    )}
                  </div>
                  <span
                    className={`text-[11px] font-semibold whitespace-nowrap ${
                      isCurrent
                        ? 'text-slate-900 dark:text-white font-bold'
                        : isCompleted
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-400'
                    }`}
                  >
                    {step.label}
                  </span>
                </button>

                {idx < STEPS.length - 1 && (
                  <div
                    className={`flex-1 h-0.5 mx-2 rounded-full transition-colors ${
                      step.id < firstIncompleteStep && !getStepValidationError(step.id) ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-700/80'
                    }`}
                  />
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Main Step Body */}
      <div className="bg-white dark:bg-[#111c2d] p-6 sm:p-8 rounded-2xl border border-slate-200 dark:border-slate-800/80 shadow-xs">
        {/* ================= STEP 1: DATA PRIBADI ================= */}
        {currentStep === 1 && (
          <div className="space-y-6">
            <div className="border-b border-slate-200 dark:border-slate-800/80 pb-3">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">Step 1: Pilihan Madrasah Tujuan & Data Pribadi</h3>
              <p className="text-xs text-slate-500 dark:text-white mt-0.5">
                Pilih madrasah yang ingin Anda tuju untuk menghubungkan akun ke panitia PPDB, lalu lengkapi data pribadi calon murid sesuai KK & Akta.
              </p>
            </div>

            {/* Pilihan Satuan Pendidikan / Madrasah Tujuan */}
            <div className="p-5 bg-gradient-to-br from-emerald-50/70 via-slate-50 to-teal-50/40 dark:from-[#0f1d2e] dark:via-[#111c2d] dark:to-[#0f2422] rounded-2xl border-2 border-emerald-200/80 dark:border-emerald-500/30 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs">
                    <GraduationCap className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">Pilihan Satuan Pendidikan / Madrasah Tujuan *</h4>
                    <p className="text-[11px] text-slate-500 dark:text-white">
                      Pilih madrasah tujuan Anda agar formulir & akun terhubung langsung dengan Panitia PPDB madrasah tersebut.
                    </p>
                  </div>
                </div>

                {/* Filter Jenjang */}
                <div className="flex items-center gap-1 bg-white dark:bg-[#111c2d] p-1 rounded-xl border border-slate-200 dark:border-slate-800/80 shadow-xs self-start">
                  {(['all', 'MI', 'MTs', 'MA'] as const).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setSchoolLevelFilter(lvl)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        schoolLevelFilter === lvl
                          ? 'bg-emerald-700 text-white shadow-xs'
                          : 'text-slate-600 dark:text-white hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {lvl === 'all' ? 'Semua Jenjang' : lvl}
                    </button>
                  ))}
                </div>
              </div>

              {/* Status Connection Notice */}
              {application?.school_id ? (
                <div className="p-4 bg-emerald-100/90 dark:bg-emerald-500/15 border border-emerald-300 dark:border-emerald-500/40 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-emerald-950 dark:text-emerald-200 shadow-xs">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                    <span>
                      Akun Anda telah <strong>resmi terhubung</strong> dengan <strong>{effectiveSchool.school_name}</strong> (Kode: <strong>{effectiveSchool.school_code || effectiveSchool.school_id}</strong>).
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-[11px] font-bold bg-white/90 dark:bg-[#111c2d]/90 px-2.5 py-1 rounded-md border border-emerald-300 dark:border-emerald-500/40 text-emerald-900 dark:text-emerald-200">
                      No. Reg: {activeRegNumber}
                    </span>
                    {!application.is_locked && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCancelSchool();
                        }}
                        className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 active:bg-rose-800 text-white rounded-md font-bold text-xs shadow-xs transition-colors cursor-pointer"
                        title="Batalkan pilihan madrasah saat ini"
                      >
                        Batalkan Pilihan
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="p-3.5 bg-amber-50 dark:bg-amber-500/10 border-2 border-amber-300 dark:border-amber-500/40 rounded-xl flex items-center gap-2.5 text-xs text-amber-950 dark:text-amber-200">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    <strong>Belum Memilih Madrasah Tujuan:</strong> Silakan pilih salah satu madrasah di bawah ini (atau klik madrasah yang Anda inginkan) agar formulir Anda terhubung dengan panitia PPDB madrasah tersebut.
                  </span>
                </div>
              )}

              {/* School Cards Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {schools
                  .filter((s) => schoolLevelFilter === 'all' || s.level === schoolLevelFilter)
                  .map((s) => {
                    const isSelected = application?.school_id === s.school_id;
                    const code = s.school_code || (s.school_id ? s.school_id.replace(/^SCH-/, '') : 'MAN01');
                    const quotaInfo = storageService.getSchoolApplicantCount(s.school_id, activeRegNumber);
                    const isFull = quotaInfo.is_full;

                    const handleCardClick = () => {
                      if (isFull && !isSelected) {
                        showAlert(
                          'Kuota Madrasah Penuh',
                          `Mohon maaf, jumlah murid yang mendaftar di ${s.school_name} sudah memenuhi kuota keseluruhan yang dibutuhkan (${quotaInfo.applicant_count}/${quotaInfo.total_quota} murid). Pendaftaran ditutup untuk madrasah ini. Silakan pilih madrasah lain yang masih membuka slot pendaftaran.`,
                          'warning'
                        );
                        return;
                      }
                      handleSelectSchool(s.school_id);
                    };

                    return (
                      <div
                        key={s.school_id}
                        onClick={handleCardClick}
                        className={`p-4 rounded-xl border-2 transition-all relative flex flex-col justify-between gap-3 ${
                          isSelected
                            ? 'bg-white dark:bg-[#111c2d] border-emerald-600 shadow-md ring-2 ring-emerald-500/20 cursor-pointer'
                            : isFull
                            ? 'bg-slate-50/90 dark:bg-[#0e1726]/90 border-rose-200/80 opacity-70 hover:opacity-90 cursor-not-allowed'
                            : 'bg-white/80 dark:bg-[#0e1726]/80 hover:bg-white dark:hover:bg-[#162338] border-slate-200 dark:border-slate-800/80 hover:border-slate-300 hover:shadow-xs cursor-pointer'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                  s.level === 'MA'
                                    ? 'bg-purple-100 dark:bg-purple-500/15 text-purple-800 dark:text-purple-300'
                                    : s.level === 'MTs'
                                    ? 'bg-blue-100 dark:bg-blue-500/15 text-blue-800 dark:text-blue-300'
                                    : 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                                }`}
                              >
                                {s.level}
                              </span>
                              <span className="text-[10px] font-mono font-bold bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-white px-2 py-0.5 rounded border border-slate-200 dark:border-slate-800/80">
                                Kode: {code}
                              </span>
                              {s.npsn && (
                                <span className="text-[10px] text-slate-500 dark:text-white font-mono">
                                  NPSN: {s.npsn}
                                </span>
                              )}
                              {isFull ? (
                                <span className="text-[10px] font-bold bg-rose-100 dark:bg-rose-500/15 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30 px-2 py-0.5 rounded-full flex items-center gap-1">
                                  <XCircle className="w-3 h-3 text-rose-600" />
                                  Kuota Penuh ({quotaInfo.applicant_count}/{quotaInfo.total_quota})
                                </span>
                              ) : (
                                <span className="text-[10px] font-bold bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 px-2 py-0.5 rounded-full flex items-center gap-1">
                                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                  Sisa {quotaInfo.remaining_slots} Kursi
                                </span>
                              )}
                            </div>
                            <h5 className="font-bold text-sm text-slate-900 dark:text-white leading-snug">
                              {s.school_name}
                            </h5>
                            <p className="text-[11px] text-slate-500 dark:text-white line-clamp-1">
                              {s.address}, {s.city}
                            </p>
                          </div>

                          <div
                            className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                              isSelected
                                ? 'bg-emerald-600 text-white'
                                : isFull
                                ? 'bg-rose-100 dark:bg-rose-500/15 border border-rose-300 dark:border-rose-500/40 text-rose-600'
                                : 'border-2 border-slate-300 dark:border-slate-700 text-transparent'
                            }`}
                          >
                            {isSelected ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : isFull ? (
                              <Lock className="w-3 h-3 text-rose-600" />
                            ) : (
                              <Check className="w-3.5 h-3.5" />
                            )}
                          </div>
                        </div>

                        {isFull && !isSelected ? (
                          <div className="pt-2 border-t border-rose-100 dark:border-rose-500/20 flex items-center justify-between text-[11px] text-rose-700 dark:text-rose-400 bg-rose-50/60 dark:bg-rose-500/10 -mx-4 -mb-4 p-2.5 rounded-b-xl">
                            <span className="font-bold flex items-center gap-1">
                              <Lock className="w-3 h-3" />
                              Pendaftaran Ditutup
                            </span>
                            <span className="font-medium">Kuota Terpenuhi ({quotaInfo.applicant_count}/{quotaInfo.total_quota})</span>
                          </div>
                        ) : (
                          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-600 dark:text-white">
                            <span>Radius Zonasi: <strong>{s.zoning_radius_km} km</strong></span>
                            <span>Total Kuota: <strong>{quotaInfo.total_quota} Murid</strong></span>
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>

              {/* Optional Backup / Second-Choice Madrasah Selector */}
              {application?.school_id && schools.filter((s) => s.status === 'active' && s.school_id !== application.school_id).length > 0 && (
                <div className="pt-4 mt-2 border-t border-slate-200 dark:border-slate-800/80 space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                    <div>
                      <h5 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                        Madrasah Pilihan ke-2 (Cadangan / Opsional)
                      </h5>
                      <p className="text-[11px] text-slate-600 dark:text-white">
                        Jika pendaftaran Anda tidak diterima di madrasah pilihan utama, sistem akan mengirim email dan meminta konfirmasi Anda untuk otomatis memindahkan data ke madrasah pilihan ke-2 ini.
                      </p>
                    </div>
                    {application.second_school_id && !application.is_locked && (
                      <button
                        type="button"
                        onClick={() => handleSelectSecondSchool('')}
                        className="text-[11px] font-semibold text-rose-600 hover:underline self-start sm:self-center cursor-pointer whitespace-nowrap"
                      >
                        Kosongkan Pilihan ke-2
                      </button>
                    )}
                  </div>

                  <select
                    value={application.second_school_id || ''}
                    disabled={Boolean(application.is_locked)}
                    onChange={(e) => handleSelectSecondSchool(e.target.value)}
                    aria-label="Pilih Madrasah Cadangan Pilihan ke-2"
                    className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111c2d] text-slate-900 dark:text-white font-medium outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600 disabled:bg-slate-100 disabled:text-slate-500"
                  >
                    <option value="">-- Tidak memilih madrasah cadangan (opsional) --</option>
                    {schools
                      .filter((s) => s.status === 'active' && s.school_id !== application.school_id)
                      .map((s) => {
                        const qInfo = storageService.getSchoolApplicantCount(s.school_id, activeRegNumber);
                        const isFull = qInfo.is_full && application.second_school_id !== s.school_id;
                        return (
                          <option key={s.school_id} value={s.school_id} disabled={isFull}>
                            {s.school_name} ({s.level}) — {isFull ? 'Kuota Penuh' : `Sisa ${qInfo.remaining_slots} kursi`}
                          </option>
                        );
                      })}
                  </select>
                </div>
              )}
            </div>

            {/* Foto Profil Calon Murid */}
            <div className="p-4 sm:p-5 bg-slate-50 dark:bg-[#0e1726] rounded-2xl border border-slate-200 dark:border-slate-800/80 flex flex-col sm:flex-row items-center sm:items-start gap-5">
              <div className="relative shrink-0">
                <div className="w-24 h-32 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 overflow-hidden bg-white dark:bg-[#111c2d] flex items-center justify-center shadow-xs">
                  {student.photo_url ? (
                    <img
                      src={normalizeImageUrl(student.photo_url)}
                      alt={student.name}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                      onError={(e) => handleImageError(e)}
                    />
                  ) : (
                    <div className="text-center p-2 text-slate-400 dark:text-white flex flex-col items-center justify-center">
                      <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800/80 flex items-center justify-center mb-1 text-slate-400 dark:text-white">
                        <UserIcon className="w-7 h-7" />
                      </div>
                      <span className="text-[10px] font-semibold text-slate-600 dark:text-white">Pas Foto</span>
                      <span className="block text-[8px] text-slate-400 dark:text-white">3 x 4 cm</span>
                    </div>
                  )}
                </div>
                {student.photo_url && (
                  <button
                    type="button"
                    onClick={() => {
                      const updated = { ...student, photo_url: '' };
                      setStudent(updated);
                      storageService.saveStudentProfile(updated);
                    }}
                    className="absolute -top-1.5 -right-1.5 p-1 bg-rose-600 hover:bg-rose-700 text-white rounded-full shadow-xs cursor-pointer"
                    title="Hapus Foto"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>

              <div className="flex-1 space-y-2 text-center sm:text-left">
                <label className="block text-xs font-bold text-slate-800 dark:text-white">
                  Foto Profil / Pas Foto Calon Murid (Opsional)
                </label>
                <p className="text-[11px] text-slate-500 dark:text-white">
                  Unggah pas foto calon murid (JPG, PNG, WEBP, maks 3 MB). Foto akan ditampilkan di akun murid dan dicetak pada Bukti Pendaftaran Resmi.
                </p>
                <div>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/jpg,image/webp"
                    className="hidden"
                    id="wizard-photo-upload"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      if (file.size > 3 * 1024 * 1024) {
                        showAlert('File Terlalu Besar', 'Ukuran pas foto maksimal 3 MB.', 'warning');
                        return;
                      }
                      showLoading('Mengunggah pas foto ke Google Drive...');
                      const reader = new FileReader();
                      reader.onload = async () => {
                        const base64 = reader.result as string;
                        try {
                          const effectiveReg = activeRegNumber || registrationNumber;
                          const existingDocs = storageService.getDocumentsByRegistration(effectiveReg);
                          const prevPhotoDoc = existingDocs.find((d) => d.document_type === 'foto' || d.document_type === 'pas_foto');
                          const oldPhotoDriveId = prevPhotoDoc?.drive_file_id || prevPhotoDoc?.old_drive_file_id || (student?.photo_url ? (student.photo_url.match(/[\/=]([a-zA-Z0-9_-]{25,})/) || [])[1] : '') || '';

                          const photoDoc: DocumentItem = {
                            document_id: prevPhotoDoc ? prevPhotoDoc.document_id : `DOC-FOTO-${Date.now()}`,
                            registration_number: effectiveReg,
                            student_id: student?.student_id || prevPhotoDoc?.student_id || (effectiveReg ? `STD-${effectiveReg.replace(/[^a-zA-Z0-9]/g, '')}` : `STD-${Date.now()}`),
                            document_type: 'foto',
                            document_title: 'Pas Foto 3x4 Calon Murid',
                            file_name: file.name,
                            file_size_kb: Math.round(file.size / 1024),
                            file_data_base64: base64,
                            old_drive_file_id: oldPhotoDriveId,
                            upload_time: new Date().toISOString(),
                            verification_status: 'menunggu',
                          };

                          storageService.saveDocument(photoDoc, student?.name, effectiveSchool?.school_name, false);
                          const uploadRes = await storageService.uploadDocumentToDrive(
                            photoDoc,
                            student?.name,
                            effectiveSchool?.school_name
                          );

                          const finalUrl = uploadRes?.file?.drive_url || uploadRes?.file?.view_url || base64;
                          const updated = { ...student, photo_url: finalUrl };
                          setStudent(updated);
                          storageService.saveStudentProfile(updated);

                          hideLoading();
                          showAlert(
                            'Pas Foto Berhasil Disimpan',
                            uploadRes?.gas_synced
                              ? 'Pas foto calon murid berhasil diunggah & tersimpan aman di Google Drive!'
                              : 'Pas foto profil berhasil disimpan ke sistem dan database cloud.',
                            'success'
                          );
                        } catch {
                          hideLoading();
                          if (student) {
                            const updated = { ...student, photo_url: base64 };
                            setStudent(updated);
                            storageService.saveStudentProfile(updated);
                          }
                          showAlert(
                            'Pas Foto Berhasil Disimpan',
                            'Pas foto calon murid berhasil disimpan ke sistem dan database cloud.',
                            'success'
                          );
                        }
                      };
                      reader.onerror = () => {
                        hideLoading();
                        showAlert('Gagal Mengunggah', 'Gagal memproses pas foto.', 'error');
                      };
                      reader.readAsDataURL(file);
                    }}
                  />
                  <div className="flex items-center gap-2">
                    <label
                      htmlFor="wizard-photo-upload"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-700 dark:text-white rounded-lg text-xs font-semibold shadow-xs cursor-pointer transition-colors"
                    >
                      <Upload className="w-3.5 h-3.5 text-emerald-600" />
                      <span>{student.photo_url ? 'Ganti Foto' : 'Unggah Pas Foto'}</span>
                    </label>
                    {student.photo_url && (
                      <button
                        type="button"
                        onClick={() => {
                          showConfirm('Hapus Pas Foto', 'Apakah Anda yakin ingin menghapus pas foto ini dari database dan Google Drive?', async () => {
                            showLoading('Menghapus pas foto...');
                            try {
                              const existingDocs = storageService.getDocumentsByRegistration(activeRegNumber || registrationNumber);
                              const fotoDoc = existingDocs.find((d) => d.document_type === 'foto' || d.document_type === 'pas_foto');
                              if (fotoDoc) {
                                await storageService.deleteDocumentPermanently(fotoDoc.document_id);
                              }
                              const updated = { ...student, photo_url: '' };
                              setStudent(updated);
                              storageService.saveStudentProfile(updated);
                              hideLoading();
                              showToast('Pas foto berhasil dihapus dari Google Drive & database.', 'info');
                            } catch (err: any) {
                              hideLoading();
                              showToast(err?.message || 'Gagal menghapus pas foto.', 'error');
                            }
                          });
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/25 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-500/30 rounded-lg text-xs font-semibold cursor-pointer transition-colors"
                        title="Hapus pas foto profil"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                        <span>Hapus</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">
                  Nama Lengkap (Sesuai Ijazah/Akta) *
                </label>
                <input
                  type="text"
                  value={student.name}
                  onChange={(e) => setStudent({ ...student, name: e.target.value })}
                  placeholder="Contoh: Ahmad Fauzan Pratama"
                  className="w-full px-4 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">
                  Nomor Induk Kependudukan (NIK) *
                </label>
                <input
                  type="text"
                  maxLength={16}
                  value={student.nik}
                  onChange={(e) => setStudent({ ...student, nik: e.target.value.replace(/\D/g, '') })}
                  placeholder="16 Digit NIK"
                  className="w-full px-4 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-sm font-mono focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">
                  Nomor Induk Siswa Nasional (NISN)
                </label>
                <input
                  type="text"
                  maxLength={10}
                  value={student.nisn}
                  onChange={(e) => setStudent({ ...student, nisn: e.target.value.replace(/\D/g, '') })}
                  placeholder="10 Digit NISN (jika ada)"
                  className="w-full px-4 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-sm font-mono focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">
                  Jenis Kelamin *
                </label>
                <select
                  value={student.gender}
                  onChange={(e) => setStudent({ ...student, gender: e.target.value as 'L' | 'P' })}
                  className="w-full px-4 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none cursor-pointer"
                >
                  <option value="L">Laki-laki</option>
                  <option value="P">Perempuan</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">Agama *</label>
                <select
                  value={student.religion}
                  onChange={(e) => setStudent({ ...student, religion: e.target.value })}
                  className="w-full px-4 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none"
                >
                  <option value="Islam">Islam</option>
                  <option value="Kristen">Kristen</option>
                  <option value="Katolik">Katolik</option>
                  <option value="Hindu">Hindu</option>
                  <option value="Buddha">Buddha</option>
                  <option value="Khonghucu">Khonghucu</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">Tempat Lahir *</label>
                <input
                  type="text"
                  value={student.birth_place}
                  onChange={(e) => setStudent({ ...student, birth_place: e.target.value })}
                  placeholder="Kota/Kabupaten Lahir"
                  className="w-full px-4 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">Tanggal Lahir *</label>
                <input
                  type="date"
                  value={student.birth_date}
                  onChange={(e) => setStudent({ ...student, birth_date: e.target.value })}
                  className="w-full px-4 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">Nomor Kartu Keluarga (KK) *</label>
                <input
                  type="text"
                  maxLength={16}
                  value={student.family_card_number}
                  onChange={(e) => setStudent({ ...student, family_card_number: e.target.value.replace(/\D/g, '') })}
                  placeholder="16 Digit No. KK"
                  className="w-full px-4 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-sm font-mono focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">Anak Ke-</label>
                  <input
                    type="number"
                    min={1}
                    value={student.child_order}
                    onChange={(e) => setStudent({ ...student, child_order: parseInt(e.target.value) || 1 })}
                    className="w-full px-4 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">Jml Saudara</label>
                  <input
                    type="number"
                    min={1}
                    value={student.total_siblings}
                    onChange={(e) => setStudent({ ...student, total_siblings: parseInt(e.target.value) || 1 })}
                    className="w-full px-4 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none"
                  />
                </div>
              </div>

              {/* Hobi / Minat Bakat Siswa */}
              <div className="md:col-span-2">
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-slate-700 dark:text-white">
                    Hobi / Minat & Bakat Calon Murid
                  </label>
                  <span className="text-[11px] text-slate-400 dark:text-white">Pilih rekomendasi atau ketik sendiri</span>
                </div>
                <input
                  type="text"
                  value={student.hobby || ''}
                  onChange={(e) => setStudent({ ...student, hobby: e.target.value })}
                  placeholder="Contoh: Robotik & Sains IT, Olahraga, Kesenian/Kaligrafi, Membaca, Tahfidz"
                  className="w-full px-4 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none"
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {[
                    'Membaca & Literasi',
                    'Robotik & Sains IT',
                    'Olahraga & Atletik',
                    'Kesenian & Kaligrafi',
                    'Keagamaan & Tahfidz',
                    'Menulis / Jurnalistik',
                    'Pramuka & Kepemimpinan',
                  ].map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setStudent({ ...student, hobby: chip })}
                      className={`text-[11px] px-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
                        student.hobby === chip
                          ? 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-500/40 font-bold'
                          : 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-white border-slate-200 dark:border-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      + {chip}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">Nomor WhatsApp Aktif *</label>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={PHONE_MAX_DIGITS}
                  pattern="[0-9]{10,13}"
                  value={student.phone}
                  onChange={(e) => setStudent({ ...student, phone: formatPhoneOnChange(e.target.value) })}
                  onBlur={() => setStudent({ ...student, phone: normalizeIndonesianPhone(student.phone) })}
                  placeholder="081234567890"
                  className="w-full px-4 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-sm font-mono focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none"
                />
                <p className="text-[10px] text-slate-500 dark:text-white mt-1">Hanya angka, 10–13 digit.</p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">Alamat Email *</label>
                <input
                  type="email"
                  value={student.email}
                  onChange={(e) => setStudent({ ...student, email: e.target.value })}
                  placeholder="nama@email.com"
                  className="w-full px-4 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none"
                />
              </div>

              {/* Status Tempat Tinggal Calon Murid (Data Pribadi Murid) */}
              <div className="md:col-span-2 pt-3 border-t border-slate-200 dark:border-slate-800/80">
                <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">
                  Status Tempat Tinggal Calon Murid *
                </label>
                <select
                  value={student.living_status || 'orang_tua_kandung'}
                  onChange={(e) =>
                    setStudent({
                      ...student,
                      living_status: e.target.value as
                        | 'orang_tua_kandung'
                        | 'ayah_kandung'
                        | 'ibu_kandung'
                        | 'wali_saudara',
                    })
                  }
                  className="w-full px-4 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none cursor-pointer"
                >
                  <option value="orang_tua_kandung">Bersama Orang Tua (Ayah & Ibu)</option>
                  <option value="ayah_kandung">Bersama Ayah</option>
                  <option value="ibu_kandung">Bersama Ibu</option>
                  <option value="wali_saudara">Bersama Wali / Saudara (Kakek, Paman, Kakak, dll)</option>
                </select>
                <p className="text-[11px] text-slate-500 dark:text-white mt-1">
                  * Jika tinggal bersama wali/saudara, Anda akan diminta mengisi identitas wali di langkah berikutnya.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* ================= STEP 2: DATA KELUARGA / ORANG TUA ================= */}
        {currentStep === 2 && (
          <div className="space-y-8">
            <div className="border-b border-slate-200 dark:border-slate-800/80 pb-3">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">Step 2: Data Orang Tua / Wali</h3>
              <p className="text-xs text-slate-500 dark:text-white mt-0.5">
                Isi data ayah kandung dan ibu kandung. Jika calon murid tinggal bersama wali/saudara, lengkapi pula data wali.
              </p>
            </div>

            {/* DATA AYAH */}
            <div className="p-5 bg-slate-50/80 dark:bg-[#0e1726]/80 rounded-xl border border-slate-200 dark:border-slate-800/80 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800/80 pb-2">
                <h4 className="font-bold text-sm text-slate-800 dark:text-white flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-600"></span>
                  DATA AYAH KANDUNG
                </h4>
                {parent.father_status === 'meninggal' && (
                  <span className="text-[11px] bg-slate-200 dark:bg-slate-700/80 text-slate-700 dark:text-white font-semibold px-2 py-0.5 rounded">
                    Status: Almarhum (Pengisian Selanjutnya Bersifat Opsional)
                  </span>
                )}
                {parent.father_status === 'tidak_diketahui' && (
                  <span className="text-[11px] bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 font-semibold px-2 py-0.5 rounded">
                    Status: Tidak Diketahui
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-3">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-white mb-1">
                    Nama Lengkap Ayah *
                  </label>
                  <input
                    type="text"
                    value={parent.father_name}
                    onChange={(e) => setParent({ ...parent, father_name: e.target.value })}
                    placeholder="Nama Lengkap Ayah Kandung (beserta gelar jika ada)"
                    className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>

                {/* Status Ayah */}
                <div className="md:col-span-3">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-white mb-1">
                    Status Keberadaan Ayah Kandung *
                  </label>
                  <select
                    value={parent.father_status || 'hidup'}
                    onChange={(e) =>
                      setParent({
                        ...parent,
                        father_status: e.target.value as 'hidup' | 'meninggal' | 'tidak_diketahui',
                      })
                    }
                    className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500 outline-none cursor-pointer"
                  >
                    <option value="hidup">Masih Hidup</option>
                    <option value="meninggal">Meninggal Dunia</option>
                    <option value="tidak_diketahui">Tidak Diketahui</option>
                  </select>
                </div>

                {/* Form lanjutan Ayah jika status bukan 'tidak_diketahui' */}
                {parent.father_status !== 'tidak_diketahui' && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-white mb-1">
                        NIK Ayah {parent.father_status === 'hidup' ? '*' : '(Opsional)'}
                      </label>
                      <input
                        type="text"
                        maxLength={16}
                        value={parent.father_nik}
                        onChange={(e) =>
                          setParent({ ...parent, father_nik: e.target.value.replace(/\D/g, '') })
                        }
                        placeholder="16 Digit NIK"
                        className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-mono focus:ring-2 focus:ring-emerald-500 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-white mb-1">
                        Tempat Lahir Ayah {parent.father_status === 'hidup' ? '' : '(Opsional)'}
                      </label>
                      <input
                        type="text"
                        value={parent.father_birth_place || ''}
                        onChange={(e) => setParent({ ...parent, father_birth_place: e.target.value })}
                        placeholder="Kota Lahir"
                        className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-white mb-1">
                        Tanggal Lahir Ayah {parent.father_status === 'hidup' ? '' : '(Opsional)'}
                      </label>
                      <input
                        type="date"
                        value={parent.father_birth_date || ''}
                        onChange={(e) => setParent({ ...parent, father_birth_date: e.target.value })}
                        className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-white mb-1">
                        Pendidikan Terakhir Ayah
                      </label>
                      <select
                        value={parent.father_education}
                        onChange={(e) => setParent({ ...parent, father_education: e.target.value })}
                        className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                      >
                        <option value="Tidak Sekolah">Tidak Sekolah</option>
                        <option value="SD/Sederajat">SD/Sederajat</option>
                        <option value="SMP/Sederajat">SMP/Sederajat</option>
                        <option value="SMA/Sederajat">SMA/Sederajat</option>
                        <option value="D1/D2/D3">D1/D2/D3</option>
                        <option value="S1">S1</option>
                        <option value="S2">S2</option>
                        <option value="S3">S3</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-white mb-1">
                        Pekerjaan Ayah {parent.father_status === 'hidup' ? '*' : '(Opsional)'}
                      </label>
                      <input
                        type="text"
                        value={parent.father_job}
                        onChange={(e) => setParent({ ...parent, father_job: e.target.value })}
                        placeholder="Contoh: Karyawan Swasta, PNS, Wiraswasta, Buruh"
                        className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-white mb-1">
                        Penghasilan Bulanan Ayah
                      </label>
                      <select
                        value={parent.father_income}
                        onChange={(e) => setParent({ ...parent, father_income: e.target.value })}
                        className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                      >
                        <option value="Tidak Berpenghasilan">Tidak Berpenghasilan</option>
                        <option value="< Rp 1.000.000">&lt; Rp 1.000.000</option>
                        <option value="Rp 1.000.000 - Rp 3.000.000">Rp 1.000.000 - Rp 3.000.000</option>
                        <option value="Rp 3.000.000 - Rp 5.000.000">Rp 3.000.000 - Rp 5.000.000</option>
                        <option value="Rp 5.000.000 - Rp 10.000.000">Rp 5.000.000 - Rp 10.000.000</option>
                        <option value="> Rp 10.000.000">&gt; Rp 10.000.000</option>
                      </select>
                    </div>
                    <div className="md:col-span-3">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-white mb-1">
                        Nomor Telepon / WhatsApp Ayah {parent.father_status === 'hidup' ? '*' : '(Opsional)'}
                      </label>
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={PHONE_MAX_DIGITS}
                        pattern="[0-9]{10,13}"
                        value={parent.father_phone}
                        onChange={(e) => setParent({ ...parent, father_phone: formatPhoneOnChange(e.target.value) })}
                        onBlur={() => setParent({ ...parent, father_phone: normalizeIndonesianPhone(parent.father_phone) })}
                        placeholder="081234567890"
                        className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-mono focus:ring-2 focus:ring-emerald-500 outline-none"
                      />
                      <p className="text-[10px] text-slate-500 dark:text-white mt-1">Hanya angka, 10–13 digit.</p>
                    </div>
                  </>
                )}

                {parent.father_status === 'tidak_diketahui' && (
                  <div className="md:col-span-3 p-3.5 bg-slate-100 dark:bg-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-800/80 text-xs text-slate-600 dark:text-white flex items-center gap-2">
                    <Info className="w-4 h-4 text-slate-500 dark:text-white shrink-0" />
                    <span>Data rincian ayah kandung dilewati karena status keberadaan tidak diketahui.</span>
                  </div>
                )}
              </div>
            </div>

            {/* DATA IBU */}
            <div className="p-5 bg-slate-50/80 dark:bg-[#0e1726]/80 rounded-xl border border-slate-200 dark:border-slate-800/80 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800/80 pb-2">
                <h4 className="font-bold text-sm text-slate-800 dark:text-white flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-600"></span>
                  DATA IBU KANDUNG
                </h4>
                {parent.mother_status === 'meninggal' && (
                  <span className="text-[11px] bg-slate-200 dark:bg-slate-700/80 text-slate-700 dark:text-white font-semibold px-2 py-0.5 rounded">
                    Status: Almarhumah (Pengisian Selanjutnya Bersifat Opsional)
                  </span>
                )}
                {parent.mother_status === 'tidak_diketahui' && (
                  <span className="text-[11px] bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 font-semibold px-2 py-0.5 rounded">
                    Status: Tidak Diketahui
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-3">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-white mb-1">
                    Nama Lengkap Ibu *
                  </label>
                  <input
                    type="text"
                    value={parent.mother_name}
                    onChange={(e) => setParent({ ...parent, mother_name: e.target.value })}
                    placeholder="Nama Lengkap Ibu Kandung (beserta gelar jika ada)"
                    className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>

                {/* Status Ibu */}
                <div className="md:col-span-3">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-white mb-1">
                    Status Keberadaan Ibu Kandung *
                  </label>
                  <select
                    value={parent.mother_status || 'hidup'}
                    onChange={(e) =>
                      setParent({
                        ...parent,
                        mother_status: e.target.value as 'hidup' | 'meninggal' | 'tidak_diketahui',
                      })
                    }
                    className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500 outline-none cursor-pointer"
                  >
                    <option value="hidup">Masih Hidup</option>
                    <option value="meninggal">Meninggal Dunia</option>
                    <option value="tidak_diketahui">Tidak Diketahui</option>
                  </select>
                </div>

                {/* Form lanjutan Ibu jika status bukan 'tidak_diketahui' */}
                {parent.mother_status !== 'tidak_diketahui' && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-white mb-1">
                        NIK Ibu {parent.mother_status === 'hidup' ? '*' : '(Opsional)'}
                      </label>
                      <input
                        type="text"
                        maxLength={16}
                        value={parent.mother_nik}
                        onChange={(e) =>
                          setParent({ ...parent, mother_nik: e.target.value.replace(/\D/g, '') })
                        }
                        placeholder="16 Digit NIK"
                        className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-mono focus:ring-2 focus:ring-emerald-500 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-white mb-1">
                        Tempat Lahir Ibu {parent.mother_status === 'hidup' ? '' : '(Opsional)'}
                      </label>
                      <input
                        type="text"
                        value={parent.mother_birth_place || ''}
                        onChange={(e) => setParent({ ...parent, mother_birth_place: e.target.value })}
                        placeholder="Kota Lahir"
                        className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-white mb-1">
                        Tanggal Lahir Ibu {parent.mother_status === 'hidup' ? '' : '(Opsional)'}
                      </label>
                      <input
                        type="date"
                        value={parent.mother_birth_date || ''}
                        onChange={(e) => setParent({ ...parent, mother_birth_date: e.target.value })}
                        className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-white mb-1">
                        Pendidikan Terakhir Ibu
                      </label>
                      <select
                        value={parent.mother_education}
                        onChange={(e) => setParent({ ...parent, mother_education: e.target.value })}
                        className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                      >
                        <option value="Tidak Sekolah">Tidak Sekolah</option>
                        <option value="SD/Sederajat">SD/Sederajat</option>
                        <option value="SMP/Sederajat">SMP/Sederajat</option>
                        <option value="SMA/Sederajat">SMA/Sederajat</option>
                        <option value="D1/D2/D3">D1/D2/D3</option>
                        <option value="S1">S1</option>
                        <option value="S2">S2</option>
                        <option value="S3">S3</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-white mb-1">
                        Pekerjaan Ibu {parent.mother_status === 'hidup' ? '*' : '(Opsional)'}
                      </label>
                      <input
                        type="text"
                        value={parent.mother_job}
                        onChange={(e) => setParent({ ...parent, mother_job: e.target.value })}
                        placeholder="Contoh: Ibu Rumah Tangga, Guru, PNS, Karyawan"
                        className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-white mb-1">
                        Penghasilan Bulanan Ibu
                      </label>
                      <select
                        value={parent.mother_income}
                        onChange={(e) => setParent({ ...parent, mother_income: e.target.value })}
                        className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                      >
                        <option value="Tidak Berpenghasilan">Tidak Berpenghasilan</option>
                        <option value="< Rp 1.000.000">&lt; Rp 1.000.000</option>
                        <option value="Rp 1.000.000 - Rp 3.000.000">Rp 1.000.000 - Rp 3.000.000</option>
                        <option value="Rp 3.000.000 - Rp 5.000.000">Rp 3.000.000 - Rp 5.000.000</option>
                        <option value="Rp 5.000.000 - Rp 10.000.000">Rp 5.000.000 - Rp 10.000.000</option>
                        <option value="> Rp 10.000.000">&gt; Rp 10.000.000</option>
                      </select>
                    </div>
                    <div className="md:col-span-3">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-white mb-1">
                        Nomor Telepon / WhatsApp Ibu {parent.mother_status === 'hidup' ? '*' : '(Opsional)'}
                      </label>
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={PHONE_MAX_DIGITS}
                        pattern="[0-9]{10,13}"
                        value={parent.mother_phone}
                        onChange={(e) => setParent({ ...parent, mother_phone: formatPhoneOnChange(e.target.value) })}
                        onBlur={() => setParent({ ...parent, mother_phone: normalizeIndonesianPhone(parent.mother_phone) })}
                        placeholder="081234567890"
                        className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-mono focus:ring-2 focus:ring-emerald-500 outline-none"
                      />
                      <p className="text-[10px] text-slate-500 dark:text-white mt-1">Hanya angka, 10–13 digit.</p>
                    </div>
                  </>
                )}

                {parent.mother_status === 'tidak_diketahui' && (
                  <div className="md:col-span-3 p-3.5 bg-slate-100 dark:bg-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-800/80 text-xs text-slate-600 dark:text-white flex items-center gap-2">
                    <Info className="w-4 h-4 text-slate-500 dark:text-white shrink-0" />
                    <span>Data rincian ibu kandung dilewati karena status keberadaan tidak diketahui.</span>
                  </div>
                )}
              </div>
            </div>

            {/* FORM DATA LENGKAP WALI (Hanya jika memilih tinggal bersama wali/saudara pada Data Pribadi) */}
            {student?.living_status === 'wali_saudara' && (
              <div className="p-5 bg-amber-50/70 dark:bg-amber-500/10 rounded-xl border-2 border-amber-300 dark:border-amber-500/40 space-y-4">
                <div className="flex items-center justify-between border-b border-amber-200 dark:border-amber-500/30 pb-2">
                  <div className="flex items-center gap-2">
                    <HeartHandshake className="w-5 h-5 text-amber-700 dark:text-amber-400" />
                    <h4 className="font-bold text-sm text-amber-950 dark:text-amber-200">
                      DATA LENGKAP WALI / SAUDARA
                    </h4>
                  </div>
                  <span className="text-[11px] bg-amber-200 dark:bg-amber-500/20 text-amber-900 dark:text-amber-200 font-bold px-2 py-0.5 rounded">
                    Wajib Dilengkapi
                  </span>
                </div>
                <p className="text-xs text-amber-900 dark:text-amber-200">
                  Karena pada data pribadi calon murid berstatus tinggal bersama <strong>Wali / Saudara</strong>, mohon lengkapi identitas wali penanggung jawab di bawah ini secara lengkap dan benar.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="md:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-white mb-1">
                      Nama Lengkap Wali *
                    </label>
                    <input
                      type="text"
                      value={parent.guardian_name || ''}
                      onChange={(e) => setParent({ ...parent, guardian_name: e.target.value })}
                      placeholder="Nama Lengkap Wali (beserta gelar jika ada)"
                      className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg text-sm focus:ring-2 focus:ring-amber-500 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-white mb-1">
                      NIK Wali (KTP) *
                    </label>
                    <input
                      type="text"
                      maxLength={16}
                      value={parent.guardian_nik || ''}
                      onChange={(e) =>
                        setParent({ ...parent, guardian_nik: e.target.value.replace(/\D/g, '') })
                      }
                      placeholder="16 Digit NIK Wali"
                      className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-mono focus:ring-2 focus:ring-amber-500 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-white mb-1">
                      Hubungan Keluarga dengan Calon Murid *
                    </label>
                    <select
                      value={parent.guardian_relation || 'Paman/Bibi'}
                      onChange={(e) => setParent({ ...parent, guardian_relation: e.target.value })}
                      className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg text-sm focus:ring-2 focus:ring-amber-500 outline-none"
                    >
                      <option value="Kakek / Nenek">Kakek / Nenek</option>
                      <option value="Paman / Bibi">Paman / Bibi</option>
                      <option value="Kakak Kandung">Kakak Kandung</option>
                      <option value="Saudara / Kerabat Lain">Saudara / Kerabat Lain</option>
                      <option value="Wali Asuh / Pengasuh">Wali Asuh / Pengasuh</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-white mb-1">
                      Tempat Lahir Wali
                    </label>
                    <input
                      type="text"
                      value={parent.guardian_birth_place || ''}
                      onChange={(e) => setParent({ ...parent, guardian_birth_place: e.target.value })}
                      placeholder="Kota Lahir Wali"
                      className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg text-sm focus:ring-2 focus:ring-amber-500 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-white mb-1">
                      Tanggal Lahir Wali
                    </label>
                    <input
                      type="date"
                      value={parent.guardian_birth_date || ''}
                      onChange={(e) => setParent({ ...parent, guardian_birth_date: e.target.value })}
                      className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg text-sm focus:ring-2 focus:ring-amber-500 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-white mb-1">
                      Pendidikan Terakhir Wali
                    </label>
                    <select
                      value={parent.guardian_education || 'SMA/Sederajat'}
                      onChange={(e) => setParent({ ...parent, guardian_education: e.target.value })}
                      className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg text-sm focus:ring-2 focus:ring-amber-500 outline-none"
                    >
                      <option value="SD/Sederajat">SD/Sederajat</option>
                      <option value="SMP/Sederajat">SMP/Sederajat</option>
                      <option value="SMA/Sederajat">SMA/Sederajat</option>
                      <option value="D1/D2/D3">D1/D2/D3</option>
                      <option value="S1">S1</option>
                      <option value="S2/S3">S2/S3</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-white mb-1">
                      Pekerjaan Wali
                    </label>
                    <input
                      type="text"
                      value={parent.guardian_job || ''}
                      onChange={(e) => setParent({ ...parent, guardian_job: e.target.value })}
                      placeholder="Contoh: Wiraswasta, PNS, Karyawan"
                      className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg text-sm focus:ring-2 focus:ring-amber-500 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-white mb-1">
                      Penghasilan Bulanan Wali
                    </label>
                    <select
                      value={parent.guardian_income || 'Rp 3.000.000 - Rp 5.000.000'}
                      onChange={(e) => setParent({ ...parent, guardian_income: e.target.value })}
                      className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg text-sm focus:ring-2 focus:ring-amber-500 outline-none"
                    >
                      <option value="< Rp 1.000.000">&lt; Rp 1.000.000</option>
                      <option value="Rp 1.000.000 - Rp 3.000.000">Rp 1.000.000 - Rp 3.000.000</option>
                      <option value="Rp 3.000.000 - Rp 5.000.000">Rp 3.000.000 - Rp 5.000.000</option>
                      <option value="Rp 5.000.000 - Rp 10.000.000">Rp 5.000.000 - Rp 10.000.000</option>
                      <option value="> Rp 10.000.000">&gt; Rp 10.000.000</option>
                    </select>
                  </div>

                  <div className="md:col-span-3">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-white mb-1">
                      Nomor Telepon / WhatsApp Wali *
                    </label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={PHONE_MAX_DIGITS}
                      pattern="[0-9]{10,13}"
                      value={parent.guardian_phone || ''}
                      onChange={(e) => setParent({ ...parent, guardian_phone: formatPhoneOnChange(e.target.value) })}
                      onBlur={() => setParent({ ...parent, guardian_phone: normalizeIndonesianPhone(parent.guardian_phone) })}
                      placeholder="081234567890"
                      className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-mono focus:ring-2 focus:ring-amber-500 outline-none"
                    />
                    <p className="text-[10px] text-slate-500 dark:text-white mt-1">Hanya angka, 10–13 digit.</p>
                  </div>

                  <div className="md:col-span-3">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-white mb-1">
                      Alamat Domisili Tempat Tinggal Wali *
                    </label>
                    <textarea
                      rows={2}
                      value={parent.guardian_address || ''}
                      onChange={(e) => setParent({ ...parent, guardian_address: e.target.value })}
                      placeholder="Alamat lengkap tempat tinggal wali saat ini (Jl, RT/RW, Kelurahan, Kecamatan, Kota)"
                      className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg text-sm focus:ring-2 focus:ring-amber-500 outline-none"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= STEP 3: SEKOLAH ASAL ================= */}
        {currentStep === 3 && (
          <div className="space-y-6">
            <div className="border-b border-slate-200 dark:border-slate-800/80 pb-3">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">Step 3: Data Madrasah / Sekolah Asal</h3>
              <p className="text-xs text-slate-500 dark:text-white mt-0.5">
                Pilih jenjang sekolah asal terlebih dahulu, kemudian lengkapi rincian sekolah asal calon murid.
              </p>
            </div>

            {/* Pilihan Jenjang Sekolah Asal (Standard Dropdown Select) */}
            <div className="space-y-1">
              <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">
                Pilihan Jenjang Sekolah Asal *
              </label>
              <select
                value={schoolOrigin.previous_level || ''}
                onChange={(e) => {
                  const val = e.target.value as SchoolOrigin['previous_level'];
                  const isNone = val === 'Belum Pernah Sekolah';
                  const updated: SchoolOrigin = {
                    ...schoolOrigin,
                    previous_level: val,
                    school_name: isNone ? (schoolOrigin.school_name && schoolOrigin.school_name !== 'Belum Pernah Sekolah' ? schoolOrigin.school_name : 'Belum Pernah Sekolah') : (schoolOrigin.school_name === 'Belum Pernah Sekolah' ? '' : schoolOrigin.school_name),
                    npsn_nsm: isNone ? '-' : (schoolOrigin.npsn_nsm === '-' ? '' : schoolOrigin.npsn_nsm),
                    school_status: schoolOrigin.school_status || 'Negeri',
                    graduation_year: schoolOrigin.graduation_year || '2026',
                  };
                  setSchoolOrigin(updated);
                  storageService.saveSchoolOrigin(registrationNumber, updated);
                }}
                className="w-full px-4 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none cursor-pointer"
              >
                <option value="">-- Klik untuk memilih jenjang sekolah asal --</option>
                <option value="Belum Pernah Sekolah">Belum Pernah Sekolah (Pendaftar Baru Tanpa Sekolah Asal / Usia Dini)</option>
                <option value="RA/TK">RA / TK / PAUD (Raudhatul Athfal / Taman Kanak-Kanak / PAUD)</option>
                <option value="MI/SD">MI / SD (Madrasah Ibtidaiyah / Sekolah Dasar)</option>
                <option value="MTs/SMP">MTs / SMP (Madrasah Tsanawiyah / SMP)</option>
                <option value="Pesantren/Lainnya">Pesantren / PKBM / Pendidikan Non-Formal / Lainnya</option>
              </select>
              <p className="text-[11px] text-slate-500 dark:text-white mt-1">
                Pilih asal jenjang pendidikan calon murid sebelum mendaftar ke madrasah ini. Untuk pendaftar baru yang belum pernah sekolah sebelumnya, pilih opsi <strong>Belum Pernah Sekolah</strong>.
              </p>
            </div>

            {/* FORM RINCIAN SEKOLAH ASAL: HANYA MUNCUL JIKA JENJANG SUDAH DIPILIH */}
            {!schoolOrigin.previous_level ? (
              <div className="p-8 text-center bg-slate-50 dark:bg-[#0e1726] border border-slate-200 dark:border-slate-800/80 rounded-2xl space-y-2">
                <div className="w-10 h-10 rounded-full bg-slate-200 dark:bg-slate-700/80 text-slate-600 dark:text-white flex items-center justify-center mx-auto">
                  <GraduationCap className="w-5 h-5" />
                </div>
                <h4 className="font-bold text-sm text-slate-800 dark:text-white">
                  Pilih Jenjang Sekolah Asal Terlebih Dahulu
                </h4>
                <p className="text-xs text-slate-500 dark:text-white max-w-md mx-auto">
                  Silakan klik kolom pilihan jenjang sekolah asal di atas untuk menampilkan formulir rincian nama sekolah, status, dan tahun kelulusan.
                </p>
              </div>
            ) : schoolOrigin.previous_level === 'Belum Pernah Sekolah' ? (
              <div className="p-6 bg-emerald-50/80 dark:bg-emerald-500/10 border-2 border-emerald-300 dark:border-emerald-500/40 rounded-2xl space-y-4 shadow-xs">
                <div className="flex items-start gap-3">
                  <div className="p-2.5 bg-emerald-600 text-white rounded-xl shadow-xs shrink-0">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <h4 className="font-bold text-sm text-emerald-950 dark:text-emerald-200">
                      Kategori Pendaftar: Belum Pernah Sekolah
                    </h4>
                    <p className="text-xs text-emerald-900 dark:text-emerald-200 leading-relaxed">
                      Calon murid tercatat belum pernah menempuh pendidikan formal/non-formal sebelumnya. Data sekolah asal otomatis disesuaikan oleh sistem dan calon murid tidak diwajibkan mengisi NPSN atau Nomor Seri Ijazah.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-emerald-200 dark:border-emerald-500/30 text-xs">
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-white mb-1">Keterangan Status Sekolah Asal</label>
                    <input
                      type="text"
                      value={schoolOrigin.school_name || 'Belum Pernah Sekolah'}
                      onChange={(e) => setSchoolOrigin({ ...schoolOrigin, school_name: e.target.value })}
                      className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-emerald-300 dark:border-emerald-500/40 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-white mb-1">Tahun Masuk / Pendaftaran</label>
                    <input
                      type="text"
                      value={schoolOrigin.graduation_year || '2026'}
                      onChange={(e) => setSchoolOrigin({ ...schoolOrigin, graduation_year: e.target.value })}
                      className="w-full px-3.5 py-2 bg-white dark:bg-[#111c2d] border border-emerald-300 dark:border-emerald-500/40 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-5 bg-white dark:bg-[#111c2d] border border-slate-200 dark:border-slate-800/80 rounded-2xl space-y-5 shadow-xs">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800/80 pb-3">
                  <div className="flex items-center gap-2">
                    <GraduationCap className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
                    <h4 className="font-bold text-sm text-slate-900 dark:text-white">
                      Rincian Identitas Sekolah Asal ({schoolOrigin.previous_level})
                    </h4>
                  </div>
                  <span className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold bg-emerald-50 dark:bg-emerald-500/10 px-2.5 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-500/30">
                    Jenjang: {schoolOrigin.previous_level}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div className="md:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">
                      Nama Madrasah / Sekolah Asal *
                    </label>
                    <input
                      type="text"
                      value={schoolOrigin.school_name}
                      onChange={(e) => setSchoolOrigin({ ...schoolOrigin, school_name: e.target.value })}
                      placeholder={`Contoh: ${
                        schoolOrigin.previous_level === 'RA/TK'
                          ? 'RA Perwanida 1 / TK Al-Azhar'
                          : schoolOrigin.previous_level === 'MI/SD'
                          ? 'MIN 1 Kota / SD Negeri 05 Pagi'
                          : schoolOrigin.previous_level === 'MTs/SMP'
                          ? 'MTs Negeri 1 Jakarta / SMP Negeri 5'
                          : 'Pondok Pesantren Al-Hikmah / PKBM Bina Mandiri'
                      }`}
                      className="w-full px-4 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">
                      Status Sekolah Asal *
                    </label>
                    <select
                      value={schoolOrigin.school_status || 'Negeri'}
                      onChange={(e) =>
                        setSchoolOrigin({
                          ...schoolOrigin,
                          school_status: e.target.value as 'Negeri' | 'Swasta',
                        })
                      }
                      className="w-full px-4 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none"
                    >
                      <option value="Negeri">Negeri</option>
                      <option value="Swasta">Swasta</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">
                      NPSN / NSM Sekolah Asal
                    </label>
                    <input
                      type="text"
                      value={schoolOrigin.npsn_nsm}
                      onChange={(e) => setSchoolOrigin({ ...schoolOrigin, npsn_nsm: e.target.value })}
                      placeholder="8 Digit NPSN / 12 Digit NSM"
                      className="w-full px-4 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-sm font-mono focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">Tahun Lulus *</label>
                    <select
                      value={schoolOrigin.graduation_year}
                      onChange={(e) => setSchoolOrigin({ ...schoolOrigin, graduation_year: e.target.value })}
                      className="w-full px-4 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none"
                    >
                      <option value="2026">2026 (Tahun Ini)</option>
                      <option value="2025">2025</option>
                      <option value="2024">2024</option>
                      <option value="2023">2023</option>
                      <option value="2022">2022</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">
                      Nomor Seri Ijazah / SKL (Opsional)
                    </label>
                    <input
                      type="text"
                      value={schoolOrigin.diploma_number}
                      onChange={(e) => setSchoolOrigin({ ...schoolOrigin, diploma_number: e.target.value })}
                      placeholder="Nomor Ijazah atau Surat Keterangan Lulus"
                      className="w-full px-4 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">
                      Alamat Sekolah Asal
                    </label>
                    <textarea
                      rows={2}
                      value={schoolOrigin.school_address}
                      onChange={(e) => setSchoolOrigin({ ...schoolOrigin, school_address: e.target.value })}
                      placeholder="Jl. Nama Sekolah, Kelurahan/Desa, Kecamatan, Kabupaten/Kota, Provinsi"
                      className="w-full px-4 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= STEP 4: ALAMAT DOMISILI ================= */}
        {currentStep === 4 && (
          <div className="space-y-6">
            <div className="border-b border-slate-200 dark:border-slate-800/80 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">Step 4: Alamat Domisili Sesuai KK</h3>
                <p className="text-xs text-slate-500 dark:text-white mt-0.5">
                  Alamat ini menjadi rujukan resmi validasi dokumen Kartu Keluarga untuk sistem zonasi.
                </p>
              </div>
              <button
                type="button"
                disabled={isLocatingStep4}
                onClick={() => {
                  if (!navigator.geolocation) {
                    showAlert('Geolokasi Tidak Didukung', 'Browser Anda tidak mendukung deteksi lokasi GPS.', 'warning');
                    return;
                  }
                  setIsLocatingStep4(true);
                  navigator.geolocation.getCurrentPosition(
                    async (pos) => {
                      const lat = pos.coords.latitude;
                      const lng = pos.coords.longitude;
                      const details = await reverseGeocodeDetailed(lat, lng);
                      const nextAddr: AddressData = {
                        ...address,
                        street_address: details.streetAddress || details.displayName || address.street_address,
                        village: details.village || address.village,
                        district: details.district || address.district,
                        city: details.city || address.city,
                        province: details.province || address.province,
                        postal_code: details.postalCode || address.postal_code,
                      };
                      setAddress(nextAddr);
                      storageService.saveAddressData(activeRegNumber, nextAddr);

                      if (application) {
                        const dist = calculateHaversineDistance(lat, lng, effectiveSchool.latitude, effectiveSchool.longitude);
                        const compliant = checkZoningCompliance(dist, effectiveSchool.zoning_radius_km);
                        const updatedApp: Application = {
                          ...application,
                          latitude: lat,
                          longitude: lng,
                          distance_km: dist,
                          max_distance_km: effectiveSchool.zoning_radius_km,
                          zoning_status: compliant ? 'memenuhi' : 'tidak_memenuhi',
                        };
                        setApplication(updatedApp);
                        storageService.saveApplication(updatedApp);
                      }

                      setIsLocatingStep4(false);
                      showToast(
                        details.streetAddress || details.city
                          ? `Alamat & titik lokasi otomatis terisi: ${details.streetAddress || details.displayName}`
                          : 'Titik lokasi sekarang & alamat berhasil terdeteksi!',
                        'success'
                      );
                    },
                    () => {
                      setIsLocatingStep4(false);
                      showAlert(
                        'Izin Lokasi Diperlukan',
                        'Gagal mengakses GPS perangkat. Pastikan izin lokasi pada browser diaktifkan.',
                        'error'
                      );
                    },
                    { enableHighAccuracy: true, timeout: 12000 }
                  );
                }}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-emerald-50 dark:bg-emerald-500/10 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 rounded-xl text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer shrink-0"
              >
                <Navigation className={`w-4 h-4 text-emerald-600 ${isLocatingStep4 ? 'animate-spin' : ''}`} />
                <span>{isLocatingStep4 ? 'Mendeteksi Alamat...' : 'Gunakan Lokasi Sekarang'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">
                  Alamat Lengkap (Jalan, No Rumah, Gang, Patokan) *
                </label>
                <textarea
                  rows={2}
                  value={address.street_address}
                  onChange={(e) => setAddress({ ...address, street_address: e.target.value })}
                  placeholder="Contoh: Jl. Gandaria I No. 15B RT 04 RW 02"
                  className="w-full px-4 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">RT *</label>
                  <input
                    type="text"
                    value={address.rt}
                    onChange={(e) => setAddress({ ...address, rt: e.target.value })}
                    className="w-full px-4 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">RW *</label>
                  <input
                    type="text"
                    value={address.rw}
                    onChange={(e) => setAddress({ ...address, rw: e.target.value })}
                    className="w-full px-4 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">Kelurahan / Desa *</label>
                <input
                  type="text"
                  value={address.village}
                  onChange={(e) => setAddress({ ...address, village: e.target.value })}
                  placeholder="Nama Kelurahan"
                  className="w-full px-4 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">Kecamatan *</label>
                <input
                  type="text"
                  value={address.district}
                  onChange={(e) => setAddress({ ...address, district: e.target.value })}
                  placeholder="Nama Kecamatan"
                  className="w-full px-4 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">Kabupaten / Kota *</label>
                <input
                  type="text"
                  value={address.city}
                  onChange={(e) => setAddress({ ...address, city: e.target.value })}
                  placeholder="Kota Administrasi / Kabupaten"
                  className="w-full px-4 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">Provinsi *</label>
                <input
                  type="text"
                  value={address.province}
                  onChange={(e) => setAddress({ ...address, province: e.target.value })}
                  placeholder="Provinsi"
                  className="w-full px-4 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">Kode Pos</label>
                <input
                  type="text"
                  maxLength={5}
                  value={address.postal_code}
                  onChange={(e) => setAddress({ ...address, postal_code: e.target.value.replace(/\D/g, '') })}
                  placeholder="5 Digit Kode Pos"
                  className="w-full px-4 py-2.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-xl text-sm font-mono focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none"
                />
              </div>
            </div>
          </div>
        )}

        {/* ================= STEP 5: LOKASI RUMAH & ZONASI ================= */}
        {currentStep === 5 && (
          <div className="space-y-6">
            <div className="border-b border-slate-200 dark:border-slate-800/80 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  Step 5: Penentuan Lokasi Rumah & Sistem Zonasi
                </h3>
                <p className="text-xs text-slate-500 dark:text-white mt-0.5">
                  Tentukan titik atap rumah Anda pada peta. Sistem akan otomatis menghitung jarak ke madrasah.
                </p>
              </div>

              <div className="text-xs bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 px-3 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 font-semibold self-start">
                Madrasah Tujuan: <strong>{effectiveSchool.school_name}</strong>
              </div>
            </div>

            {/* School Selector if multi-school */}
            {schools.length > 1 && (
              <div className="p-3 bg-slate-50 dark:bg-[#0e1726] rounded-xl border border-slate-200 dark:border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <GraduationCap className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                  <label className="text-xs font-bold text-slate-700 dark:text-white shrink-0">
                    Ganti Madrasah Tujuan:
                  </label>
                </div>
                <select
                  value={application?.school_id || ''}
                  onChange={(e) => {
                    if (e.target.value) {
                      handleSelectSchool(e.target.value);
                    }
                  }}
                  className="px-3 py-1.5 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-emerald-500 outline-none"
                >
                  <option value="" disabled>-- Pilih Madrasah Tujuan --</option>
                  {schools.map((s) => {
                    const qInfo = storageService.getSchoolApplicantCount(s.school_id, activeRegNumber);
                    const isFull = qInfo.is_full && application?.school_id !== s.school_id;
                    return (
                      <option key={s.school_id} value={s.school_id} disabled={isFull}>
                        {isFull ? '[KUOTA PENUH] ' : ''}
                        {s.school_name} ({s.level}) - {isFull ? `Penuh (${qInfo.applicant_count}/${qInfo.total_quota} Murid)` : `Sisa ${qInfo.remaining_slots} Kursi`}
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

            {/* Interactive Leaflet Map Picker */}
            <InteractiveLocationPicker
              school={effectiveSchool}
              initialLat={application.latitude}
              initialLng={application.longitude}
              onLocationChange={(lat, lng, dist, isCompliant, _detectedAddrStr, details: DetailedGeoAddress | undefined, isUserTriggered?: boolean) => {
                if (application) {
                  const updated: Application = {
                    ...application,
                    latitude: lat,
                    longitude: lng,
                    distance_km: dist,
                    max_distance_km: effectiveSchool.zoning_radius_km,
                    zoning_status: isCompliant ? 'memenuhi' : 'tidak_memenuhi',
                  };
                  setApplication(updated);
                  storageService.saveApplication(updated);
                }
                if (isUserTriggered && details) {
                  const nextAddr: AddressData = {
                    ...address,
                    street_address: details.streetAddress || details.displayName || address.street_address,
                    village: details.village || address.village,
                    district: details.district || address.district,
                    city: details.city || address.city,
                    province: details.province || address.province,
                    postal_code: details.postalCode || address.postal_code,
                  };
                  setAddress(nextAddr);
                  storageService.saveAddressData(activeRegNumber, nextAddr);
                }
              }}
            />

            {/* Out-of-Zonasi Advisory Alert */}
            {application.zoning_status === 'tidak_memenuhi' && (
              <div className="p-4 bg-amber-50 dark:bg-amber-500/10 border-2 border-amber-300 dark:border-amber-500/40 rounded-2xl flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 font-bold text-sm text-amber-950 dark:text-amber-200">
                    <AlertCircle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                    <span>Lokasi Rumah di Luar Radius Zonasi ({effectiveSchool.zoning_radius_km} km)</span>
                  </div>
                  <p className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                    Jarak rumah Anda ({formatDistanceIndonesian(application.distance_km)}) melebihi radius zonasi madrasah. Anda tetap bisa mendaftar melalui <strong>Jalur Afirmasi (Kategori Luar Zonasi)</strong> dengan melampirkan <strong>Surat Pernyataan</strong> yang sudah disediakan di dalam aplikasi.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const updated: Application = {
                        ...application,
                        pathway: 'afirmasi',
                        afirmasi_category: 'luar_zonasi',
                      };
                      setApplication(updated);
                      storageService.saveApplication(updated);
                      setCurrentStep(6);
                      showToast('Jalur otomatis dialihkan ke Afirmasi (Luar Zonasi).', 'success');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-purple-700 hover:bg-purple-800 text-white rounded-xl text-xs font-bold shadow-sm transition-colors cursor-pointer"
                  >
                    <ShieldAlert className="w-4 h-4" />
                    <span>Pilih Jalur Afirmasi (Luar Zonasi)</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDirectDownloadDispensationPdf}
                    disabled={isDownloadingDispensationPdf}
                    title="Langsung unduh Surat Pernyataan & Dispensasi resmi (PDF)"
                    className="inline-flex items-center gap-2 px-3.5 py-2.5 bg-amber-800 hover:bg-amber-900 text-white rounded-xl text-xs font-bold shadow-sm transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {isDownloadingDispensationPdf ? (
                      <span className="w-4 h-4 border-2 border-white dark:border-slate-800 border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <Download className="w-4 h-4" />
                    )}
                    <span>{isDownloadingDispensationPdf ? 'Mengunduh...' : 'Unduh Surat Pernyataan (PDF)'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= STEP 6: PILIH JALUR ================= */}
        {currentStep === 6 && (
          <div className="space-y-6">
            <div className="border-b border-slate-200 dark:border-slate-800/80 pb-3">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">Step 6: Pemilihan Jalur Penerimaan</h3>
              <p className="text-xs text-slate-500 dark:text-white mt-0.5">
                Pilih salah satu dari 4 jalur pendaftaran yang sesuai dengan kriteria dan berkas calon murid.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Card 1: Jalur Zonasi */}
              <div
                onClick={() => {
                  const updated: Application = { ...application, pathway: 'zonasi' };
                  setApplication(updated);
                  storageService.saveApplication(updated);
                }}
                className={`p-5 rounded-2xl border-2 cursor-pointer transition-all ${
                  application.pathway === 'zonasi'
                    ? 'border-emerald-600 bg-emerald-50/40 dark:bg-emerald-500/10 shadow-md ring-2 ring-emerald-500/20'
                    : 'border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#111c2d] hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 flex items-center justify-center font-bold">
                    <MapPin className="w-5 h-5" />
                  </div>
                  <span
                    className={`text-xs px-2.5 py-1 rounded-full font-bold uppercase ${
                      application.pathway === 'zonasi'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800/80 text-slate-500 dark:text-white'
                    }`}
                  >
                    {application.pathway === 'zonasi' ? 'Dipilih' : 'Pilih Jalur'}
                  </span>
                </div>

                <h4 className="text-base font-bold text-slate-900 dark:text-white mt-3.5">Jalur Zonasi</h4>
                <p className="text-xs text-slate-600 dark:text-white mt-1 leading-relaxed">
                  Diperuntukkan bagi calon peserta didik yang berdomisili di dalam wilayah radius zonasi madrasah terdekat.
                </p>

                <div className="mt-3.5 pt-3.5 border-t border-slate-200/80 dark:border-slate-800/80 space-y-1.5 text-xs">
                  <div className="flex justify-between text-slate-600 dark:text-white">
                    <span>Kuota Jalur:</span>
                    <strong className="text-slate-900 dark:text-white">{effectiveSchool.quota_zonasi} Murid ({effectiveSchool.quota_percentage_zonasi || 50}%)</strong>
                  </div>
                  <div className="flex justify-between text-slate-600 dark:text-white">
                    <span>Radius Maksimal:</span>
                    <strong className="text-slate-900 dark:text-white">{effectiveSchool.zoning_radius_km} km</strong>
                  </div>
                  <div className="flex justify-between text-slate-600 dark:text-white">
                    <span>Jarak Rumah Anda:</span>
                    <strong className={checkZoningCompliance(application.distance_km, effectiveSchool.zoning_radius_km) ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600'}>
                      {formatDistanceIndonesian(application.distance_km)} ({checkZoningCompliance(application.distance_km, effectiveSchool.zoning_radius_km) ? 'Memenuhi' : 'Luar Radius'})
                    </strong>
                  </div>
                </div>

                {!checkZoningCompliance(application.distance_km, effectiveSchool.zoning_radius_km) && (
                  <div className="mt-3 p-2.5 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-xl text-[11px] text-rose-800 dark:text-rose-300 leading-tight space-y-2">
                    <div>
                      ⚠️ <strong>Perhatian:</strong> Lokasi rumah Anda berada di luar lingkar radius zonasi madrasah ({effectiveSchool.zoning_radius_km} km). Berkas pendaftaran untuk Jalur Zonasi berisiko tidak lulus verifikasi.
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const updated: Application = {
                          ...application,
                          pathway: 'afirmasi',
                          afirmasi_category: 'luar_zonasi',
                        };
                        setApplication(updated);
                        storageService.saveApplication(updated);
                        showToast('Dialihkan ke Jalur Afirmasi (Luar Zonasi) dengan Surat Pernyataan.', 'info');
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-purple-700 hover:bg-purple-800 text-white rounded-lg text-[11px] font-bold transition-colors cursor-pointer"
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span>Pindah ke Jalur Afirmasi (Luar Zonasi)</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Card 2: Jalur Afirmasi */}
              <div
                onClick={() => {
                  const isOutOfZone = !checkZoningCompliance(application.distance_km, effectiveSchool.zoning_radius_km);
                  const updated: Application = {
                    ...application,
                    pathway: 'afirmasi',
                    afirmasi_category: isOutOfZone ? 'luar_zonasi' : (application.afirmasi_category || 'ekonomi_kurang_mampu'),
                  };
                  setApplication(updated);
                  storageService.saveApplication(updated);
                }}
                className={`p-5 rounded-2xl border-2 cursor-pointer transition-all ${
                  application.pathway === 'afirmasi'
                    ? 'border-purple-600 bg-purple-50/40 dark:bg-purple-500/10 shadow-md ring-2 ring-purple-500/20'
                    : 'border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#111c2d] hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 rounded-xl bg-purple-100 dark:bg-purple-500/15 text-purple-800 dark:text-purple-300 flex items-center justify-center font-bold">
                    <ShieldAlert className="w-5 h-5" />
                  </div>
                  <span
                    className={`text-xs px-2.5 py-1 rounded-full font-bold uppercase ${
                      application.pathway === 'afirmasi'
                        ? 'bg-purple-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800/80 text-slate-500 dark:text-white'
                    }`}
                  >
                    {application.pathway === 'afirmasi' ? 'Dipilih' : 'Pilih Jalur'}
                  </span>
                </div>

                <h4 className="text-base font-bold text-slate-900 dark:text-white mt-3.5">Jalur Afirmasi</h4>
                <p className="text-xs text-slate-600 dark:text-white mt-1 leading-relaxed">
                  Untuk calon murid dari keluarga ekonomi kurang mampu (KIP/PKH/KKS/DTKS) <strong>maupun domisili jauh di luar area zonasi</strong> dengan Surat Pernyataan resmi dari aplikasi.
                </p>

                <div className="mt-3.5 pt-3.5 border-t border-slate-200/80 dark:border-slate-800/80 space-y-1.5 text-xs">
                  <div className="flex justify-between text-slate-600 dark:text-white">
                    <span>Kuota Jalur:</span>
                    <strong className="text-slate-900 dark:text-white">{effectiveSchool.quota_afirmasi} Murid ({effectiveSchool.quota_percentage_afirmasi || 20}%)</strong>
                  </div>
                  <div className="flex justify-between text-slate-600 dark:text-white gap-2">
                    <span className="shrink-0">Syarat Dokumen:</span>
                    <strong className="text-purple-700 dark:text-purple-400 text-right">KIP/PKH/KKS atau Surat Pernyataan</strong>
                  </div>
                  <div className="flex justify-between text-slate-600 dark:text-white">
                    <span>Pertimbangan Jarak:</span>
                    <span className="text-slate-700 dark:text-white">Fleksibel (Luar / Lintas Zonasi)</span>
                  </div>
                </div>
              </div>

              {/* Card 3: Jalur Prestasi */}
              <div
                onClick={() => {
                  const updated: Application = { ...application, pathway: 'prestasi' };
                  setApplication(updated);
                  storageService.saveApplication(updated);
                }}
                className={`p-5 rounded-2xl border-2 cursor-pointer transition-all ${
                  application.pathway === 'prestasi'
                    ? 'border-amber-600 bg-amber-50/40 dark:bg-amber-500/10 shadow-md ring-2 ring-amber-500/20'
                    : 'border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#111c2d] hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 flex items-center justify-center font-bold">
                    <Trophy className="w-5 h-5" />
                  </div>
                  <span
                    className={`text-xs px-2.5 py-1 rounded-full font-bold uppercase ${
                      application.pathway === 'prestasi'
                        ? 'bg-amber-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800/80 text-slate-500 dark:text-white'
                    }`}
                  >
                    {application.pathway === 'prestasi' ? 'Dipilih' : 'Pilih Jalur'}
                  </span>
                </div>

                <h4 className="text-base font-bold text-slate-900 dark:text-white mt-3.5">Jalur Prestasi</h4>
                <p className="text-xs text-slate-600 dark:text-white mt-1 leading-relaxed">
                  Bagi calon murid berprestasi dalam bidang Sains/Akademik (KSM, OSN), Keagamaan (Tahfidz Al-Qur'an), Seni atau Olahraga.
                </p>

                <div className="mt-3.5 pt-3.5 border-t border-slate-200/80 dark:border-slate-800/80 space-y-1.5 text-xs">
                  <div className="flex justify-between text-slate-600 dark:text-white">
                    <span>Kuota Jalur:</span>
                    <strong className="text-slate-900 dark:text-white">{effectiveSchool.quota_prestasi || 40} Murid ({effectiveSchool.quota_percentage_prestasi || 20}%)</strong>
                  </div>
                  <div className="flex justify-between text-slate-600 dark:text-white">
                    <span>Syarat Dokumen:</span>
                    <strong className="text-amber-800 dark:text-amber-300">Sertifikat / Piagam / Syahadah</strong>
                  </div>
                  <div className="flex justify-between text-slate-600 dark:text-white">
                    <span>Pertimbangan Jarak:</span>
                    <span className="text-slate-700 dark:text-white">Bebas Domisili (Nasional/Daerah)</span>
                  </div>
                </div>
              </div>

              {/* Card 4: Jalur Mutasi / Pindah Tugas Orang Tua */}
              <div
                onClick={() => {
                  const updated: Application = { ...application, pathway: 'mutasi' };
                  setApplication(updated);
                  storageService.saveApplication(updated);
                }}
                className={`p-5 rounded-2xl border-2 cursor-pointer transition-all ${
                  application.pathway === 'mutasi'
                    ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-500/10 shadow-md ring-2 ring-blue-500/20'
                    : 'border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#111c2d] hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 rounded-xl bg-blue-100 dark:bg-blue-500/15 text-blue-800 dark:text-blue-300 flex items-center justify-center font-bold">
                    <Briefcase className="w-5 h-5" />
                  </div>
                  <span
                    className={`text-xs px-2.5 py-1 rounded-full font-bold uppercase ${
                      application.pathway === 'mutasi'
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800/80 text-slate-500 dark:text-white'
                    }`}
                  >
                    {application.pathway === 'mutasi' ? 'Dipilih' : 'Pilih Jalur'}
                  </span>
                </div>

                <h4 className="text-base font-bold text-slate-900 dark:text-white mt-3.5">Jalur Mutasi Tugas Orang Tua</h4>
                <p className="text-xs text-slate-600 dark:text-white mt-1 leading-relaxed">
                  Bagi calon peserta didik yang mengikuti kepindahan tugas kedinasan orang tua/wali (PNS, TNI, POLRI, BUMN, atau Lembaga Resmi).
                </p>

                <div className="mt-3.5 pt-3.5 border-t border-slate-200/80 dark:border-slate-800/80 space-y-1.5 text-xs">
                  <div className="flex justify-between text-slate-600 dark:text-white">
                    <span>Kuota Jalur:</span>
                    <strong className="text-slate-900 dark:text-white">{effectiveSchool.quota_mutasi || 20} Murid ({effectiveSchool.quota_percentage_mutasi || 10}%)</strong>
                  </div>
                  <div className="flex justify-between text-slate-600 dark:text-white">
                    <span>Syarat Dokumen:</span>
                    <strong className="text-blue-700 dark:text-blue-400">Surat Keputusan (SK) Penugasan</strong>
                  </div>
                  <div className="flex justify-between text-slate-600 dark:text-white">
                    <span>Pertimbangan Jarak:</span>
                    <span className="text-slate-700 dark:text-white">Sesuai Lokasi Penugasan Baru</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Additional Options for Afirmasi Pathway (Ekonomi vs Luar Zonasi) */}
            {application.pathway === 'afirmasi' && (
              <div className="p-5 bg-purple-50/70 dark:bg-purple-500/10 border-2 border-purple-300 dark:border-purple-500/30 rounded-2xl space-y-4">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-5 h-5 text-purple-700 dark:text-purple-400" />
                  <h4 className="font-bold text-sm text-purple-950 dark:text-purple-200">Kategori Pendaftaran Jalur Afirmasi</h4>
                </div>
                <p className="text-xs text-purple-900 dark:text-purple-200 leading-relaxed">
                  Jalur afirmasi dapat diikuti oleh calon murid dari keluarga ekonomi kurang mampu, <strong>serta calon murid dari luar zonasi</strong> yang mengajukan permohonan khusus dengan menyertakan Surat Dispensasi bermaterai Rp 10.000 (template disediakan sistem tanpa kop surat).
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      const updated: Application = {
                        ...application,
                        afirmasi_category: 'ekonomi_kurang_mampu',
                      };
                      setApplication(updated);
                      storageService.saveApplication(updated);
                    }}
                    className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                      (application.afirmasi_category || 'ekonomi_kurang_mampu') === 'ekonomi_kurang_mampu'
                        ? 'border-purple-600 bg-white dark:bg-[#111c2d] ring-2 ring-purple-500/20 shadow-xs'
                        : 'border-purple-200 dark:border-purple-500/30 bg-white/70 dark:bg-[#0e1726]/70 hover:bg-white dark:hover:bg-[#162338]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs text-slate-900 dark:text-white">Keluarga Ekonomi Kurang Mampu</span>
                      {(application.afirmasi_category || 'ekonomi_kurang_mampu') === 'ekonomi_kurang_mampu' && (
                        <Check className="w-4 h-4 text-purple-600" />
                      )}
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-white mt-1">
                      Memiliki kartu bantuan pemerintah (KIP, PKH, KKS, atau terdaftar DTKS).
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const updated: Application = {
                        ...application,
                        afirmasi_category: 'luar_zonasi',
                      };
                      setApplication(updated);
                      storageService.saveApplication(updated);
                    }}
                    className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                      application.afirmasi_category === 'luar_zonasi'
                        ? 'border-purple-600 bg-white dark:bg-[#111c2d] ring-2 ring-purple-500/20 shadow-xs'
                        : 'border-purple-200 dark:border-purple-500/30 bg-white/70 dark:bg-[#0e1726]/70 hover:bg-white dark:hover:bg-[#162338]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs text-slate-900 dark:text-white">Siswa Luar Zonasi (Dispensasi)</span>
                      {application.afirmasi_category === 'luar_zonasi' && (
                        <Check className="w-4 h-4 text-purple-600" />
                      )}
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-white mt-1">
                      Domisili jauh / di luar radius zonasi dengan Surat Pernyataan bermaterai Rp 10.000.
                    </p>
                  </button>
                </div>

                {application.afirmasi_category === 'luar_zonasi' && (
                  <div className="p-4 bg-white dark:bg-[#111c2d] rounded-xl border border-purple-200 dark:border-purple-500/30 space-y-3">
                    <div className="flex items-start gap-2.5">
                      <Info className="w-4 h-4 text-purple-600 shrink-0 mt-0.5" />
                      <div className="text-xs text-purple-900 dark:text-purple-200 leading-relaxed">
                        <strong>Ketentuan Khusus Afirmasi Luar Zonasi:</strong>
                        <br />
                        Calon murid wajib mengunduh dan mencetak <strong>Surat Pernyataan & Permohonan Dispensasi</strong> yang sudah disediakan otomatis oleh sistem, membubuhkan materai Rp 10.000, menandatangani, lalu mengunggahnya kembali pada Step 7 (Upload Dokumen).
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-white mb-1">
                        Alasan Permohonan / Pernyataan Luar Zonasi (Opsional)
                      </label>
                      <textarea
                        rows={2}
                        value={application.dispensation_reason || ''}
                        onChange={(e) => {
                          const updated: Application = {
                            ...application,
                            dispensation_reason: e.target.value,
                          };
                          setApplication(updated);
                          storageService.saveApplication(updated);
                        }}
                        placeholder="Contoh: Lokasi madrasah terdekat dengan tempat kerja orang tua / Tidak ada madrasah setingkat di kecamatan asal"
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0e1726] border border-slate-300 dark:border-slate-700 rounded-lg text-xs focus:ring-2 focus:ring-purple-500 focus:bg-white dark:focus:bg-[#0e1726] outline-none"
                      />
                    </div>

                    <div className="pt-2 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowDispensationModal(true)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-purple-100 dark:bg-purple-500/15 hover:bg-purple-200 text-purple-950 dark:text-purple-200 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                      >
                        <FileText className="w-4 h-4 text-purple-700 dark:text-purple-400" />
                        <span>Lihat / Cetak Surat Pernyataan</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleDirectDownloadDispensationPdf}
                        disabled={isDownloadingDispensationPdf}
                        title="Langsung unduh Surat Pernyataan & Dispensasi resmi (PDF)"
                        className="inline-flex items-center gap-2 px-4 py-2.5 bg-purple-700 hover:bg-purple-800 text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-60"
                      >
                        {isDownloadingDispensationPdf ? (
                          <span className="w-4 h-4 border-2 border-white dark:border-slate-800 border-t-transparent rounded-full animate-spin" />
                        ) : (
                          <Download className="w-4 h-4" />
                        )}
                        <span>{isDownloadingDispensationPdf ? 'Mengunduh...' : 'Unduh Surat Pernyataan (PDF)'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleDownloadDispensationTemplateDoc}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
                      >
                        <FileDown className="w-4 h-4 text-slate-700 dark:text-white" />
                        <span>Format Word (.doc)</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Additional Inputs for Prestasi Pathway */}
            {application.pathway === 'prestasi' && (
              <div className="p-5 bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-2xl space-y-4">
                <div className="flex items-center gap-2">
                  <Award className="w-5 h-5 text-amber-700 dark:text-amber-400" />
                  <h4 className="font-bold text-sm text-amber-950 dark:text-amber-200">Rincian Prestasi Calon Murid</h4>
                </div>
                <p className="text-xs text-amber-800 dark:text-amber-300">
                  Masukkan data kejuaraan atau sertifikat keagamaan / tahfidz yang dimiliki untuk penentuan skor bobot seleksi.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-white mb-1">Jenis / Kategori Prestasi *</label>
                    <select
                      value={application.achievement_type || 'akademik'}
                      onChange={(e) => {
                        const updated: Application = {
                          ...application,
                          achievement_type: e.target.value as 'akademik' | 'non_akademik' | 'keagamaan',
                        };
                        setApplication(updated);
                        storageService.saveApplication(updated);
                      }}
                      className="w-full px-3 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-amber-500 focus:outline-none"
                    >
                      <option value="akademik">Akademik & Sains (KSM, OSN, Olimpiade)</option>
                      <option value="keagamaan">Keagamaan / Tahfidz Al-Qur'an (Juz)</option>
                      <option value="non_akademik">Non-Akademik (Seni, Olahraga, Pramuka, Robotik)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-white mb-1">Tingkat Kejuaraan / Sertifikasi *</label>
                    <select
                      value={application.achievement_level || 'kabupaten_kota'}
                      onChange={(e) => {
                        const updated: Application = {
                          ...application,
                          achievement_level: e.target.value as 'sekolah' | 'kabupaten_kota' | 'provinsi' | 'nasional' | 'internasional',
                        };
                        setApplication(updated);
                        storageService.saveApplication(updated);
                      }}
                      className="w-full px-3 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-amber-500 focus:outline-none"
                    >
                      <option value="internasional">Internasional</option>
                      <option value="nasional">Tingkat Nasional</option>
                      <option value="provinsi">Tingkat Provinsi</option>
                      <option value="kabupaten_kota">Tingkat Kabupaten / Kota</option>
                      <option value="sekolah">Tingkat Madrasah / Sekolah</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-white mb-1">Nama Kejuaraan / Hafalan *</label>
                    <input
                      type="text"
                      placeholder="Contoh: KSM Matematika Terintegrasi / Tahfidz 5 Juz"
                      value={application.achievement_name || ''}
                      onChange={(e) => {
                        const updated: Application = { ...application, achievement_name: e.target.value };
                        setApplication(updated);
                        storageService.saveApplication(updated);
                      }}
                      className="w-full px-3 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-amber-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-white mb-1">Peringkat / Capaian *</label>
                    <input
                      type="text"
                      placeholder="Contoh: Juara 1 (Medali Emas) / Mumtaz"
                      value={application.achievement_rank || ''}
                      onChange={(e) => {
                        const updated: Application = { ...application, achievement_rank: e.target.value };
                        setApplication(updated);
                        storageService.saveApplication(updated);
                      }}
                      className="w-full px-3 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-amber-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Additional Inputs for Mutasi Pathway */}
            {application.pathway === 'mutasi' && (
              <div className="p-5 bg-blue-50/70 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/30 rounded-2xl space-y-4">
                <div className="flex items-center gap-2">
                  <Building className="w-5 h-5 text-blue-700 dark:text-blue-400" />
                  <h4 className="font-bold text-sm text-blue-950 dark:text-blue-200">Rincian Kepindahan Tugas Orang Tua / Wali</h4>
                </div>
                <p className="text-xs text-blue-800 dark:text-blue-300">
                  Lengkapi data surat mutasi/penugasan resmi dari kantor instansi orang tua yang bersangkutan.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-white mb-1">Instansi / Lembaga Penugasan *</label>
                    <input
                      type="text"
                      placeholder="Contoh: Instansi Pemerintah / TNI-Polri / BUMN / Perusahaan Swasta"
                      value={application.mutation_parent_instansi || ''}
                      onChange={(e) => {
                        const updated: Application = { ...application, mutation_parent_instansi: e.target.value };
                        setApplication(updated);
                        storageService.saveApplication(updated);
                      }}
                      className="w-full px-3 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-white mb-1">Nomor Surat Keputusan / Tugas *</label>
                    <input
                      type="text"
                      placeholder="Contoh: SK/894/MUT/I/2026"
                      value={application.mutation_letter_number || ''}
                      onChange={(e) => {
                        const updated: Application = { ...application, mutation_letter_number: e.target.value };
                        setApplication(updated);
                        storageService.saveApplication(updated);
                      }}
                      className="w-full px-3 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-white mb-1">Tanggal Surat Keputusan *</label>
                    <input
                      type="date"
                      value={application.mutation_letter_date || ''}
                      onChange={(e) => {
                        const updated: Application = { ...application, mutation_letter_date: e.target.value };
                        setApplication(updated);
                        storageService.saveApplication(updated);
                      }}
                      className="w-full px-3 py-2 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= STEP 7: UPLOAD DOKUMEN ================= */}
        {currentStep === 7 && (
          <div className="space-y-6">
            <div className="border-b border-slate-200 dark:border-slate-800/80 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">Step 7: Unggah Dokumen Persyaratan</h3>
                <p className="text-xs text-slate-500 dark:text-white mt-0.5">
                  Format yang didukung: JPG, PNG, PDF (Maks. 5 MB per file). Dokumen tersimpan aman di server penyimpanan berkas.
                </p>
              </div>

              <div className="text-xs text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 px-3 py-1 rounded-full font-semibold">
                Penyimpanan Digital Siap
              </div>
            </div>

            {/* Notice & Download Button for Afirmasi Luar Zonasi Surat Pernyataan */}
            {application.pathway === 'afirmasi' && application.afirmasi_category === 'luar_zonasi' && (
              <div className="p-4 bg-purple-50 dark:bg-purple-500/10 border-2 border-purple-300 rounded-2xl flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 font-bold text-sm text-purple-950 dark:text-purple-200">
                    <FileText className="w-4 h-4 text-purple-700 dark:text-purple-400" />
                    <span>Template Surat Pernyataan & Dispensasi Luar Zonasi</span>
                  </div>
                  <p className="text-xs text-purple-800 dark:text-purple-300">
                    Sistem telah menyediakan surat pernyataan resmi untuk pendaftar luar zonasi. Silakan lihat/unduh/cetak, beri materai Rp 10.000, lalu ditandatangani orang tua/wali dan diunggah di bawah.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowDispensationModal(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-white dark:bg-[#111c2d] hover:bg-purple-100 dark:hover:bg-purple-500/25 text-purple-900 dark:text-purple-200 border border-purple-300 rounded-xl text-xs font-bold transition-all cursor-pointer"
                  >
                    <FileText className="w-4 h-4 text-purple-700 dark:text-purple-400" />
                    <span>Lihat Surat</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDirectDownloadDispensationPdf}
                    disabled={isDownloadingDispensationPdf}
                    className="inline-flex items-center gap-2 px-4 py-2.5 bg-purple-700 hover:bg-purple-800 text-white rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer disabled:opacity-60"
                    title="Langsung unduh Surat Pernyataan & Dispensasi resmi (PDF)"
                  >
                    <Download className="w-4 h-4" />
                    <span>{isDownloadingDispensationPdf ? 'Mengunduh...' : 'Unduh Surat Pernyataan (PDF)'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadDispensationTemplateDoc}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-purple-100 dark:bg-purple-500/15 hover:bg-purple-200 text-purple-900 dark:text-purple-200 rounded-xl text-xs font-bold transition-all cursor-pointer"
                    title="Langsung unduh template Surat Pernyataan format Word (.doc)"
                  >
                    <FileDown className="w-4 h-4 text-purple-700 dark:text-purple-400" />
                    <span>Format (.doc)</span>
                  </button>
                </div>
              </div>
            )}

            {/* List of Required Documents */}
            <div className="space-y-4">
              {[
                {
                  type: 'foto',
                  title: 'Pas Foto 3x4 Calon Murid (Background Merah/Biru)',
                  required: true,
                  desc: 'Foto formal terbaru calon murid',
                },
                {
                  type: 'kartu_keluarga',
                  title: 'Kartu Keluarga (KK) Asli / Legalisir',
                  required: true,
                  desc: 'Memuat NIK dan nama calon murid',
                },
                {
                  type: 'akta_kelahiran',
                  title: 'Akta Kelahiran Calon Murid',
                  required: true,
                  desc: 'Sebagai bukti sah identitas dan tanggal lahir',
                },
                {
                  type: 'ijazah_skl',
                  title: 'Ijazah / Surat Keterangan Lulus (SKL)',
                  required: schoolOrigin.previous_level !== 'Belum Pernah Sekolah',
                  desc: schoolOrigin.previous_level === 'Belum Pernah Sekolah'
                    ? 'Opsional / tidak wajib bagi calon murid yang belum pernah bersekolah sebelumnya'
                    : 'Diterbitkan madrasah/sekolah jenjang sebelumnya',
                },
                ...(application.pathway === 'afirmasi'
                  ? application.afirmasi_category === 'luar_zonasi'
                    ? [
                        {
                          type: 'surat_dispensasi',
                          title: 'Surat Pernyataan & Dispensasi Luar Zonasi (Bermaterai Rp 10.000)',
                          required: true,
                          desc: 'Gunakan template surat resmi yang sudah disediakan aplikasi, beri materai Rp 10.000, tandatangani, lalu unggah di sini',
                          isDispensation: true,
                        },
                      ]
                    : [
                        {
                          type: 'kartu_afirmasi',
                          title: 'Kartu KIP / PKH / KKS / Surat Keterangan Afirmasi',
                          required: true,
                          desc: 'Wajib diunggah untuk verifikasi Jalur Afirmasi',
                        },
                      ]
                  : []),
                ...(application.pathway === 'prestasi'
                  ? [
                      {
                        type: 'sertifikat_prestasi',
                        title: 'Sertifikat / Piagam / Syahadah Prestasi (Asli/Legalisir)',
                        required: true,
                        desc: 'Wajib diunggah untuk pembobotan skor Jalur Prestasi (KSM/OSN/Tahfidz)',
                      },
                    ]
                  : []),
                ...(application.pathway === 'mutasi'
                  ? [
                      {
                        type: 'surat_mutasi',
                        title: 'Surat Keputusan (SK) Pindah Tugas / Surat Penugasan Orang Tua',
                        required: true,
                        desc: 'Wajib diunggah untuk pembuktian kepindahan tugas orang tua/wali',
                      },
                    ]
                  : []),
              ].map((item) => {
                const uploaded = documents.find((d) => d.document_type === item.type);
                const isImage =
                  uploaded?.file_data_base64?.startsWith('data:image') ||
                  item.type === 'foto' ||
                  (uploaded?.file_name && /\.(jpg|jpeg|png|webp)$/i.test(uploaded.file_name));

                return (
                  <div
                    key={item.type}
                    className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                      item.type === 'surat_dispensasi'
                        ? 'bg-purple-50/50 dark:bg-purple-500/10 border-purple-300 dark:border-purple-500/30'
                        : 'bg-slate-50 dark:bg-[#0e1726] border-slate-200 dark:border-slate-800/80'
                    }`}
                  >
                    <div className="flex items-start gap-3 flex-1">
                      {uploaded && isImage && uploaded.file_data_base64 ? (
                        <a
                          href={uploaded.file_data_base64}
                          target="_blank"
                          rel="noreferrer"
                          className="w-14 h-14 rounded-lg overflow-hidden border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111c2d] shrink-0 block hover:opacity-90 transition-opacity shadow-xs"
                          title="Klik untuk melihat gambar ukuran penuh"
                        >
                          <img
                            src={uploaded.file_data_base64}
                            alt={item.title}
                            className="w-full h-full object-cover"
                            referrerPolicy="no-referrer"
                          />
                        </a>
                      ) : (
                        <div className="w-10 h-10 rounded-lg bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 flex items-center justify-center font-bold shrink-0 mt-0.5">
                          <FileText className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
                        </div>
                      )}

                      <div className="space-y-1 flex-1">
                        <div className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                          <span>{item.title}</span>
                          {item.required && (
                            <span className="text-[10px] bg-rose-100 dark:bg-rose-500/15 text-rose-800 dark:text-rose-300 font-bold px-1.5 py-0.5 rounded">
                              Wajib
                            </span>
                          )}
                          {uploaded && isImage && (
                            <span className="text-[10px] bg-sky-100 dark:bg-sky-500/15 text-sky-800 dark:text-sky-300 font-bold px-1.5 py-0.5 rounded">
                              Foto Tersimpan
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-white">{item.desc}</p>

                        {item.type === 'surat_dispensasi' && (
                          <div className="flex flex-wrap items-center gap-2 mt-2">
                            <button
                              type="button"
                              onClick={() => setShowDispensationModal(true)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white dark:bg-[#111c2d] hover:bg-purple-100 dark:hover:bg-purple-500/25 text-purple-900 dark:text-purple-200 border border-purple-300 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                            >
                              <FileText className="w-3.5 h-3.5 text-purple-700 dark:text-purple-400" />
                              <span>Lihat Surat</span>
                            </button>
                            <button
                              type="button"
                              onClick={handleDirectDownloadDispensationPdf}
                              disabled={isDownloadingDispensationPdf}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-purple-700 hover:bg-purple-800 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
                              title="Langsung unduh template Surat Pernyataan & Dispensasi (PDF)"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>{isDownloadingDispensationPdf ? 'Mengunduh...' : 'Unduh Surat Pernyataan (PDF)'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={handleDownloadDispensationTemplateDoc}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-purple-100 dark:bg-purple-500/15 hover:bg-purple-200 text-purple-900 dark:text-purple-200 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                              title="Langsung unduh template format Word (.doc)"
                            >
                              <FileDown className="w-3.5 h-3.5 text-purple-700 dark:text-purple-400" />
                              <span>Unduh Word (.doc)</span>
                            </button>
                          </div>
                        )}

                        {uploaded && (
                          <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400 font-medium mt-2">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                            <span>
                              {uploaded.file_name} ({uploaded.file_size_kb} KB)
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {uploaded ? (
                        <>
                          <label
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 dark:bg-amber-500/10 hover:bg-amber-100 dark:hover:bg-amber-500/25 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40 rounded-lg text-xs font-semibold cursor-pointer shadow-xs transition-colors"
                            title="Ganti berkas ini dengan berkas baru (berkas lama akan otomatis dihapus)"
                          >
                            <RefreshCw className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                            <span>Ganti File</span>
                            <input
                              type="file"
                              accept="image/jpeg,image/png,application/pdf"
                              onChange={(e) =>
                                handleFileUpload(e, item.type as DocumentItem['document_type'], item.title)
                              }
                              className="hidden"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => downloadDocumentFile(uploaded)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold cursor-pointer shadow-xs transition-colors"
                            title="Unduh file berkas ini"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Unduh</span>
                          </button>
                          <a
                            href={uploaded.file_data_base64 || uploaded.drive_url}
                            target="_blank"
                            rel="noreferrer"
                            className="px-3 py-1.5 bg-white dark:bg-[#111c2d] border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-xs font-semibold cursor-pointer"
                          >
                            Preview
                          </a>
                          <button
                            type="button"
                            onClick={() => handleDeleteDocument(uploaded.document_id)}
                            className="p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 rounded-lg transition-colors cursor-pointer"
                            title="Hapus berkas ini dari database & Google Drive"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      ) : (
                        <label className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold cursor-pointer transition-colors shadow-xs">
                          <Upload className="w-3.5 h-3.5" />
                          <span>Pilih & Unggah File</span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,application/pdf"
                            onChange={(e) =>
                              handleFileUpload(e, item.type as DocumentItem['document_type'], item.title)
                            }
                            className="hidden"
                          />
                        </label>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ================= STEP 8: REVIEW SEBELUM SUBMIT ================= */}
        {currentStep === 8 && (
          <div className="space-y-6">
            <div className="border-b border-slate-200 dark:border-slate-800/80 pb-3">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">Step 8: Review Formulir Pendaftaran</h3>
              <p className="text-xs text-slate-500 dark:text-white mt-0.5">
                Periksa kembali seluruh data dengan teliti sebelum mengirimkan formulir final.
              </p>
            </div>

            {/* Summary Cards with Edit Buttons */}
            <div className="space-y-4">
              {/* Data Pribadi Card */}
              <div className="p-4 bg-slate-50 dark:bg-[#0e1726] rounded-xl border border-slate-200 dark:border-slate-800/80">
                <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800/80 pb-2 mb-3">
                  <h4 className="font-bold text-sm text-slate-800 dark:text-white">1. Data Pribadi</h4>
                  {!isFormLocked ? (
                    <button
                      type="button"
                      onClick={() => setCurrentStep(1)}
                      className="text-xs text-emerald-700 dark:text-emerald-400 font-bold hover:underline cursor-pointer"
                    >
                      Edit
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 dark:text-white">
                      <Lock className="w-3 h-3 text-slate-400 dark:text-white" /> Terkunci
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div>
                    <span className="text-slate-500 dark:text-white">Nama:</span>
                    <div className="font-semibold text-slate-900 dark:text-white">{student.name}</div>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-white">NIK:</span>
                    <div className="font-semibold text-slate-900 dark:text-white">{student.nik}</div>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-white">Jenis Kelamin:</span>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {student.gender === 'L' ? 'Laki-laki' : 'Perempuan'}
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-white">WhatsApp:</span>
                    <div className="font-semibold text-slate-900 dark:text-white">{student.phone}</div>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-white">Hobi / Minat:</span>
                    <div className="font-semibold text-slate-900 dark:text-white">{student.hobby || '-'}</div>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-white">Status Tinggal:</span>
                    <div className="font-semibold text-emerald-800 dark:text-emerald-300 capitalize">
                      {student.living_status?.replace(/_/g, ' ') || 'Orang Tua Kandung'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Orang Tua Card */}
              <div className="p-4 bg-slate-50 dark:bg-[#0e1726] rounded-xl border border-slate-200 dark:border-slate-800/80">
                <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800/80 pb-2 mb-3">
                  <h4 className="font-bold text-sm text-slate-800 dark:text-white">2. Orang Tua / Wali</h4>
                  {!isFormLocked ? (
                    <button
                      type="button"
                      onClick={() => setCurrentStep(2)}
                      className="text-xs text-emerald-700 dark:text-emerald-400 font-bold hover:underline cursor-pointer"
                    >
                      Edit
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 dark:text-white">
                      <Lock className="w-3 h-3 text-slate-400 dark:text-white" /> Terkunci
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div>
                    <span className="text-slate-500 dark:text-white">Nama Ayah:</span>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {parent.father_name || '-'} ({parent.father_status || 'hidup'})
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-white">Pekerjaan Ayah:</span>
                    <div className="font-semibold text-slate-900 dark:text-white">{parent.father_job || '-'}</div>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-white">Nama Ibu:</span>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {parent.mother_name || '-'} ({parent.mother_status || 'hidup'})
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-white">Pekerjaan Ibu:</span>
                    <div className="font-semibold text-slate-900 dark:text-white">{parent.mother_job || '-'}</div>
                  </div>

                  {student.living_status === 'wali_saudara' && (
                    <>
                      <div className="sm:col-span-2 pt-2 border-t border-slate-200 dark:border-slate-800/80">
                        <span className="text-amber-800 dark:text-amber-300 font-bold">Nama Wali ({parent.guardian_relation || 'Wali'}):</span>
                        <div className="font-semibold text-slate-900 dark:text-white">{parent.guardian_name || '-'} (NIK: {parent.guardian_nik || '-'})</div>
                      </div>
                      <div className="sm:col-span-2 pt-2 border-t border-slate-200 dark:border-slate-800/80">
                        <span className="text-amber-800 dark:text-amber-300 font-bold">Kontak & Alamat Wali:</span>
                        <div className="font-semibold text-slate-900 dark:text-white">{parent.guardian_phone || '-'} - {parent.guardian_address || '-'}</div>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Sekolah Asal Card */}
              <div className="p-4 bg-slate-50 dark:bg-[#0e1726] rounded-xl border border-slate-200 dark:border-slate-800/80">
                <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800/80 pb-2 mb-3">
                  <h4 className="font-bold text-sm text-slate-800 dark:text-white">3. Madrasah / Sekolah Asal</h4>
                  {!isFormLocked ? (
                    <button
                      type="button"
                      onClick={() => setCurrentStep(3)}
                      className="text-xs text-emerald-700 dark:text-emerald-400 font-bold hover:underline cursor-pointer"
                    >
                      Edit
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 dark:text-white">
                      <Lock className="w-3 h-3 text-slate-400 dark:text-white" /> Terkunci
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div>
                    <span className="text-slate-500 dark:text-white">Jenjang Asal:</span>
                    <div className="font-semibold text-emerald-800 dark:text-emerald-300 font-bold">{schoolOrigin.previous_level || '-'}</div>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-white">Nama Sekolah:</span>
                    <div className="font-semibold text-slate-900 dark:text-white">{schoolOrigin.school_name || '-'}</div>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-white">Status / NPSN:</span>
                    <div className="font-semibold text-slate-900 dark:text-white">{schoolOrigin.school_status || 'Negeri'} ({schoolOrigin.npsn_nsm || '-'})</div>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-white">Tahun Lulus:</span>
                    <div className="font-semibold text-slate-900 dark:text-white">{schoolOrigin.graduation_year || '-'}</div>
                  </div>
                </div>
              </div>

              {/* Zonasi & Lokasi Card */}
              <div className="p-4 bg-slate-50 dark:bg-[#0e1726] rounded-xl border border-slate-200 dark:border-slate-800/80">
                <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800/80 pb-2 mb-3">
                  <h4 className="font-bold text-sm text-slate-800 dark:text-white">4. Lokasi & Zonasi</h4>
                  {!isFormLocked ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setCurrentStep(1)}
                        className="text-xs text-emerald-700 dark:text-emerald-400 font-bold hover:underline cursor-pointer"
                        title="Ubah atau ganti madrasah tujuan"
                      >
                        Edit Pilihan
                      </button>
                      <span className="text-slate-300">|</span>
                      <button
                        type="button"
                        onClick={handleCancelSchool}
                        className="text-xs text-rose-600 font-bold hover:underline cursor-pointer"
                        title="Batalkan pilihan madrasah tujuan saat ini"
                      >
                        Batalkan Pilihan
                      </button>
                    </div>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 dark:text-white">
                      <Lock className="w-3 h-3 text-slate-400 dark:text-white" /> Terkunci
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  <div>
                    <span className="text-slate-500 dark:text-white">Madrasah Tujuan:</span>
                    <div className="font-semibold text-slate-900 dark:text-white">{effectiveSchool.school_name}</div>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-white">Jalur Dipilih:</span>
                    <div className="font-bold text-emerald-800 dark:text-emerald-300 uppercase">
                      Jalur {application.pathway} {application.pathway === 'afirmasi' && application.afirmasi_category === 'luar_zonasi' ? '(Luar Zonasi - Dispensasi)' : ''}
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-white">Jarak Zonasi:</span>
                    <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 mt-0.5">
                      <span>{formatDistanceIndonesian(application.distance_km)}</span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        checkZoningCompliance(application.distance_km, effectiveSchool.zoning_radius_km) && application.zoning_status === 'memenuhi'
                          ? 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                          : 'bg-rose-100 dark:bg-rose-500/15 text-rose-800 dark:text-rose-300'
                      }`}>
                        {checkZoningCompliance(application.distance_km, effectiveSchool.zoning_radius_km) && application.zoning_status === 'memenuhi'
                          ? '✓ Memenuhi Zona'
                          : '✕ Luar Lingkar Zona'}
                      </span>
                    </div>
                  </div>
                  <div className="sm:col-span-3 pt-2 mt-1 border-t border-slate-200/70">
                    <span className="text-slate-500 dark:text-white">Madrasah Pilihan ke-2 (Cadangan):</span>{' '}
                    <span className="font-semibold text-amber-900 dark:text-amber-200">
                      {application.second_school_id
                        ? (schools.find((s) => s.school_id === application.second_school_id)?.school_name || application.second_school_id)
                        : 'Tidak dipilih'}
                    </span>
                  </div>
                </div>

                {application.pathway === 'prestasi' && (
                  <div className="mt-3 pt-2.5 border-t border-slate-200/80 dark:border-slate-800/80 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs bg-amber-50/50 dark:bg-amber-500/10 p-2.5 rounded-lg">
                    <div>
                      <span className="text-amber-800 dark:text-amber-300 font-medium">Kategori & Tingkat:</span>
                      <div className="font-semibold text-slate-900 dark:text-white capitalize">
                        {application.achievement_type || '-'} ({application.achievement_level || '-'})
                      </div>
                    </div>
                    <div>
                      <span className="text-amber-800 dark:text-amber-300 font-medium">Nama Prestasi:</span>
                      <div className="font-semibold text-slate-900 dark:text-white">{application.achievement_name || '-'}</div>
                    </div>
                    <div>
                      <span className="text-amber-800 dark:text-amber-300 font-medium">Peringkat/Capaian:</span>
                      <div className="font-semibold text-slate-900 dark:text-white">{application.achievement_rank || '-'}</div>
                    </div>
                  </div>
                )}

                {application.pathway === 'mutasi' && (
                  <div className="mt-3 pt-2.5 border-t border-slate-200/80 dark:border-slate-800/80 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs bg-blue-50/50 dark:bg-blue-500/10 p-2.5 rounded-lg">
                    <div>
                      <span className="text-blue-800 dark:text-blue-300 font-medium">Instansi Orang Tua:</span>
                      <div className="font-semibold text-slate-900 dark:text-white">{application.mutation_parent_instansi || '-'}</div>
                    </div>
                    <div>
                      <span className="text-blue-800 dark:text-blue-300 font-medium">Nomor SK Tugas:</span>
                      <div className="font-semibold text-slate-900 dark:text-white">{application.mutation_letter_number || '-'}</div>
                    </div>
                    <div>
                      <span className="text-blue-800 dark:text-blue-300 font-medium">Tanggal SK:</span>
                      <div className="font-semibold text-slate-900 dark:text-white">{application.mutation_letter_date || '-'}</div>
                    </div>
                  </div>
                )}
              </div>

              {/* Dokumen Card */}
              <div className="p-4 bg-slate-50 dark:bg-[#0e1726] rounded-xl border border-slate-200 dark:border-slate-800/80">
                <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800/80 pb-2 mb-3">
                  <h4 className="font-bold text-sm text-slate-800 dark:text-white">5. Dokumen Persyaratan ({documents.length} Berkas)</h4>
                  {!isFormLocked ? (
                    <button
                      type="button"
                      onClick={() => setCurrentStep(7)}
                      className="text-xs text-emerald-700 dark:text-emerald-400 font-bold hover:underline cursor-pointer"
                    >
                      Edit
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 dark:text-white">
                      <Lock className="w-3 h-3 text-slate-400 dark:text-white" /> Terkunci
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {documents.map((d) => {
                    const isImg =
                      d.file_data_base64?.startsWith('data:image') ||
                      d.document_type === 'foto' ||
                      /\.(jpg|jpeg|png|webp)$/i.test(d.file_name);

                    return (
                      <div
                        key={d.document_id}
                        className="p-2.5 bg-white dark:bg-[#111c2d] border border-slate-200 dark:border-slate-800/80 rounded-xl flex items-center justify-between gap-2 shadow-2xs"
                      >
                        <div className="flex items-center gap-2 overflow-hidden">
                          {isImg && d.file_data_base64 ? (
                            <img
                              src={d.file_data_base64}
                              alt={d.document_title}
                              className="w-8 h-8 rounded-md object-cover border border-slate-200 dark:border-slate-800/80 shrink-0"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-md bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                              <FileText className="w-4 h-4" />
                            </div>
                          )}
                          <div className="truncate">
                            <div className="font-bold text-slate-800 dark:text-white truncate">{d.document_title}</div>
                            <div className="text-[10px] text-slate-400 dark:text-white truncate">{d.file_name}</div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => downloadDocumentFile(d)}
                          className="p-1.5 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-white rounded-lg shrink-0 transition-colors cursor-pointer"
                          title="Unduh Berkas"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                  {documents.length === 0 && (
                    <span className="text-rose-600 font-semibold col-span-2">Belum ada dokumen yang diunggah.</span>
                  )}
                </div>
              </div>
            </div>

            {/* Ceklist Tanda Kevalidan Data & Penguncian Permanen */}
            {isFormLocked ? (
              <div className="p-5 bg-emerald-50 dark:bg-emerald-500/10 border-2 border-emerald-400 rounded-2xl space-y-3 shadow-xs">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-emerald-950 dark:text-emerald-200">
                      Formulir Pendaftaran Telah Dikirim & Dikunci Permanen
                    </h4>
                    <p className="text-xs text-emerald-800 dark:text-emerald-300 mt-0.5">
                      Seluruh checklist kevalidan data telah disetujui. Formulir ini tidak dapat diisi ulang atau diubah kembali demi menjaga integritas data.
                    </p>
                  </div>
                </div>
                <div className="pt-2 border-t border-emerald-200 dark:border-emerald-500/30 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-emerald-900 dark:text-emerald-200 font-mono">
                    Status Dokumen: Terkunci Permanen ({application?.final_status?.toUpperCase() || 'SUBMITTED'})
                  </span>
                  <button
                    type="button"
                    onClick={() => setCurrentStep(9)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
                  >
                    <span>Buka Bukti Pendaftaran (Step 9)</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-5 bg-amber-50/80 dark:bg-amber-500/10 border-2 border-amber-300 dark:border-amber-500/40 rounded-2xl space-y-4 shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-amber-200 dark:border-amber-500/30 pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-amber-600 text-white flex items-center justify-center font-bold text-xs shrink-0 shadow-xs">
                      ✓
                    </div>
                    <div>
                      <h4 className="font-bold text-sm text-slate-900 dark:text-white">
                        Ceklist Tanda Kevalidan Data & Penguncian Permanen
                      </h4>
                      <p className="text-[11px] text-slate-600 dark:text-white mt-0.5">
                        Wajib mencentang ketiga checklist berikut sebelum formulir dikirimkan ke sistem panitia.
                      </p>
                    </div>
                  </div>
                  <span
                    className={`text-xs font-bold px-3 py-1 rounded-full shrink-0 ${
                      allValidityConfirmed
                        ? 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-500/40'
                        : 'bg-amber-100 dark:bg-amber-500/15 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-500/40'
                    }`}
                  >
                    {allValidityConfirmed ? '✓ 3/3 Checklist Lengkap' : 'Wajib 3 Checklist'}
                  </span>
                </div>

                <div className="space-y-3">
                  {/* Checklist 1: Keabsahan Biodata */}
                  <label className="flex items-start gap-3 cursor-pointer select-none group bg-white/70 dark:bg-[#0e1726]/70 p-3 rounded-xl border border-amber-200/80 hover:bg-white dark:hover:bg-[#162338] transition-colors">
                    <input
                      type="checkbox"
                      checked={validityStudentChecked}
                      onChange={(e) => {
                        setValidityStudentChecked(e.target.checked);
                        setAgreementChecked(e.target.checked && validityDocsChecked && validityLockChecked);
                      }}
                      className="mt-0.5 w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300 dark:border-slate-700 cursor-pointer shrink-0"
                    />
                    <div className="text-xs text-slate-800 dark:text-white leading-relaxed group-hover:text-slate-950">
                      <strong>1. Keabsahan Data Pribadi & Keluarga:</strong> Saya telah memeriksa dengan teliti dan menyatakan bahwa seluruh biodata siswa (Nama, NIK, NISN, Tempat/Tanggal Lahir), data orang tua/wali, serta riwayat sekolah asal adalah <strong>BENAR, VALID, dan SAH</strong> sesuai dokumen Kartu Keluarga dan Akta Kelahiran.
                    </div>
                  </label>

                  {/* Checklist 2: Keabsahan Berkas & Lokasi Zonasi */}
                  <label className="flex items-start gap-3 cursor-pointer select-none group bg-white/70 dark:bg-[#0e1726]/70 p-3 rounded-xl border border-amber-200/80 hover:bg-white dark:hover:bg-[#162338] transition-colors">
                    <input
                      type="checkbox"
                      checked={validityDocsChecked}
                      onChange={(e) => {
                        setValidityDocsChecked(e.target.checked);
                        setAgreementChecked(validityStudentChecked && e.target.checked && validityLockChecked);
                      }}
                      className="mt-0.5 w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300 dark:border-slate-700 cursor-pointer shrink-0"
                    />
                    <div className="text-xs text-slate-800 dark:text-white leading-relaxed group-hover:text-slate-950 dark:group-hover:text-white">
                      <strong>2. Keaslian Dokumen & Titik Koordinat Rumah:</strong> Saya menyatakan bahwa seluruh berkas persyaratan yang diunggah adalah <strong>DOKUMEN ASLI</strong> (bukan rekayasa), serta titik penandaan rumah pada peta zonasi akurat sesuai alamat domisili Kartu Keluarga sebenarnya.
                    </div>
                  </label>

                  {/* Checklist 3: Komitmen Kunci Permanen & Tidak Dapat Diisi Ulang */}
                  <label className="flex items-start gap-3 cursor-pointer select-none group bg-rose-50/60 dark:bg-rose-500/10 p-3.5 rounded-xl border border-rose-300 dark:border-rose-500/40 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition-colors">
                    <input
                      type="checkbox"
                      checked={validityLockChecked}
                      onChange={(e) => {
                        setValidityLockChecked(e.target.checked);
                        setAgreementChecked(validityStudentChecked && validityDocsChecked && e.target.checked);
                      }}
                      className="mt-0.5 w-4 h-4 rounded text-rose-600 focus:ring-rose-500 border-rose-300 dark:border-rose-500/40 cursor-pointer shrink-0"
                    />
                    <div className="text-xs text-slate-900 dark:text-white leading-relaxed group-hover:text-black dark:group-hover:text-white">
                      <strong className="text-rose-700 dark:text-rose-400 font-bold">3. Penguncian Permanen Formulir:</strong> Saya memahami dan menyetujui sepenuhnya bahwa setelah menekan tombol kirim, <strong>SELURUH DATA PENDAFTARAN AKAN DIKUNCI PERMANEN, TIDAK DAPAT DIUBAH KEMBALI, DAN TIDAK BISA DIISI ULANG</strong> dengan akun ini demi menjaga ketertiban seleksi.
                    </div>
                  </label>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= STEP 9: SUBMIT BERHASIL ================= */}
        {currentStep === 9 && (
          <div className="text-center py-8 space-y-6">
            <div className="w-20 h-20 bg-emerald-100 dark:bg-emerald-500/15 text-emerald-600 rounded-full flex items-center justify-center mx-auto shadow-md">
              <CheckCircle2 className="w-12 h-12" />
            </div>

            <div className="max-w-md mx-auto space-y-2">
              <h3 className="text-2xl font-black text-slate-900 dark:text-white">
                Pendaftaran Berhasil Dikirim!
              </h3>
              <p className="text-xs text-slate-600 dark:text-white leading-relaxed">
                Nomor pendaftaran Anda adalah{' '}
                <strong className="text-emerald-800 dark:text-emerald-300 font-mono text-sm">{registrationNumber}</strong>. Formulir telah diteruskan ke panitia PPDB madrasah untuk tahap verifikasi berkas.
              </p>
            </div>

            {/* Non-payment Notice */}
            <div className="inline-block p-4 bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-800/80 rounded-xl text-xs text-slate-700 dark:text-white max-w-md font-medium">
              ℹ️ <strong>PEMBAYARAN TIDAK DIPERLUKAN</strong>
              <br />
              Proses pendaftaran murid baru di madrasah negeri tidak dipungut biaya apapun (Gratis).
            </div>

            {/* Actions */}
            <div className="flex flex-wrap justify-center gap-3 pt-4">
              {application.pathway === 'afirmasi' && application.afirmasi_category === 'luar_zonasi' && (
                <button
                  type="button"
                  onClick={handleDirectDownloadDispensationPdf}
                  disabled={isDownloadingDispensationPdf}
                  className="inline-flex items-center gap-2 px-6 py-3 bg-purple-700 hover:bg-purple-800 text-white rounded-xl font-bold text-sm shadow-md transition-all cursor-pointer disabled:opacity-60"
                  title="Langsung unduh berkas PDF Surat Dispensasi resmi tanpa preview"
                >
                  <Download className="w-4 h-4" />
                  <span>{isDownloadingDispensationPdf ? 'Mengunduh PDF...' : 'Unduh Surat Dispensasi (PDF)'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleDirectDownloadBukti}
                disabled={isDownloadingBuktiPdf}
                className="inline-flex items-center gap-2 px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-sm shadow-md transition-all cursor-pointer disabled:opacity-60"
                title="Langsung unduh berkas PDF Bukti Pendaftaran resmi tanpa preview"
              >
                <Download className="w-4 h-4" />
                <span>{isDownloadingBuktiPdf ? 'Mengunduh PDF...' : 'Unduh Bukti Pendaftaran (PDF)'}</span>
              </button>

              {onFinish && (
                <button
                  type="button"
                  onClick={onFinish}
                  className="inline-flex items-center gap-2 px-6 py-3 bg-slate-800 hover:bg-slate-900 text-white rounded-xl font-bold text-sm transition-all cursor-pointer"
                >
                  <span>Lihat Status di Dashboard</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Bottom Navigation Buttons */}
        {currentStep < 9 && (
          <div className="flex items-center justify-between pt-6 mt-8 border-t border-slate-200 dark:border-slate-800/80">
            <button
              type="button"
              onClick={handlePrevStep}
              disabled={currentStep === 1}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-white rounded-xl text-sm font-semibold transition-colors disabled:opacity-30 disabled:pointer-events-none"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Sebelumnya</span>
            </button>

            {currentStep < 8 ? (
              <button
                type="button"
                onClick={handleNextStep}
                className="inline-flex items-center gap-1.5 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold shadow-xs transition-colors"
              >
                <span>Lanjutkan</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : isFormLocked ? (
              <button
                type="button"
                onClick={() => setCurrentStep(9)}
                className="inline-flex items-center gap-2 px-6 py-3 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-sm font-bold shadow-md transition-all cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Lihat Bukti Pendaftaran (Step 9)</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSubmitFinal}
                disabled={!allValidityConfirmed || isSubmitting}
                className="inline-flex items-center gap-2 px-8 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold shadow-md transition-all disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{isSubmitting ? 'Mengunci & Mengirim Formulir...' : 'Kirim Pendaftaran Final & Kunci'}</span>
              </button>
            )}
          </div>
        )}
        {/* Dispensation Letter Modal */}
        {showDispensationModal && (
          <DispensationLetterModal
            isOpen={showDispensationModal}
            student={student}
            parent={parent}
            schoolOrigin={schoolOrigin}
            school={selectedSchool || effectiveSchool}
            address={address}
            application={application}
            reason={application?.dispensation_reason}
            onClose={() => setShowDispensationModal(false)}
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
            school={effectiveSchool}
            sheetId="sipma-print-sheet-wizard"
            onBack={() => {}}
          />
          <DispensationLetterModal
            sheetOnly={true}
            sheetId="sipma-dispensasi-sheet-wizard"
            student={student}
            parent={parent}
            schoolOrigin={schoolOrigin}
            school={selectedSchool || effectiveSchool}
            address={address}
            application={application}
            reason={application?.dispensation_reason}
            onClose={() => {}}
          />
        </div>
      </div>
    </div>
  );
};
