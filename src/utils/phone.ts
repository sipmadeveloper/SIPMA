/**
 * Utilitas Normalisasi & Validasi Nomor Telepon / WhatsApp Indonesia
 * Memastikan setiap nomor HP/WhatsApp yang diinput (baik berawalan 08, +62, 62, maupun 8)
 * hanya berisi angka, dibatasi panjangnya (10-13 digit), dan tersimpan dalam format '0...'.
 */

export const PHONE_MIN_DIGITS = 10;
export const PHONE_MAX_DIGITS = 13;

export function normalizeIndonesianPhone(phone: string | number | null | undefined): string {
  if (phone === null || phone === undefined) return '';
  let str = String(phone).trim();
  if (!str) return '';

  // Hapus tanda kutip tunggal jika ada di awal (misal format sheet)
  if (str.startsWith("'")) {
    str = str.substring(1).trim();
  }

  const hasPlus = str.startsWith('+');
  let digits = str.replace(/[^\d]/g, '');
  if (!digits) return '';

  // Jika berawalan +62 atau 62: ubah 62 menjadi 0
  if ((hasPlus || digits.startsWith('62')) && digits.startsWith('62')) {
    digits = '0' + digits.slice(2);
  } else if (digits.startsWith('8')) {
    // Jika langsung 8 (misal 81234567890), tambahkan 0 di depan -> 081234567890
    digits = '0' + digits;
  }

  return digits.slice(0, PHONE_MAX_DIGITS);
}

/**
 * Validasi nomor telepon / WhatsApp Indonesia (10-13 digit angka, diawali 0)
 */
export function isValidIndonesianPhone(phone: string | number | null | undefined): boolean {
  const norm = normalizeIndonesianPhone(phone);
  if (!norm) return false;
  return norm.startsWith('0') && norm.length >= PHONE_MIN_DIGITS && norm.length <= PHONE_MAX_DIGITS;
}

/**
 * Format nomor telepon khusus saat penulisan ke Google Sheets
 * Menambahkan awalan kutip tunggal (') agar Google Sheets memperlakukannya sebagai teks murni.
 */
export function formatPhoneForSheet(phone: string | number | null | undefined): string {
  const norm = normalizeIndonesianPhone(phone);
  if (!norm) return '';
  return norm.startsWith("'") ? norm : `'${norm}`;
}

/**
 * Handler onChange untuk input form telepon / WhatsApp
 * Mengonversi +62 / 62 menjadi 0, hanya menerima angka, dan membatasi maksimal 13 digit.
 */
export function formatPhoneOnChange(val: string): string {
  if (!val) return '';
  const cleaned = val.trim();
  if (cleaned.startsWith('+62')) {
    return ('0' + cleaned.slice(3).replace(/[^\d]/g, '')).slice(0, PHONE_MAX_DIGITS);
  }
  if (cleaned.startsWith('62') && cleaned.length >= 3) {
    return ('0' + cleaned.slice(2).replace(/[^\d]/g, '')).slice(0, PHONE_MAX_DIGITS);
  }
  // Hanya izinkan angka murni dan batasi maksimal PHONE_MAX_DIGITS digit
  return cleaned.replace(/[^\d]/g, '').slice(0, PHONE_MAX_DIGITS);
}
