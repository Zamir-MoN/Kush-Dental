/**
 * Kush Dental Clinic — Central Business Entity Configuration
 * Single Source of Truth for clinic details, address, contacts, and opening hours.
 * Confirmed flagship clinic location: Marathahalli, Bengaluru, Karnataka.
 */

export interface ClinicBranchInfo {
  name: string;
  branchName: string;
  isFlagship: boolean;
  addressLine: string;
  locality: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  countryCode: string;
  formattedAddress: string;
  phone: string;
  phoneFormatted: string;
  email: string;
  mapCid: string;
  mapUrl: string;
  mapEmbedUrl: string;
}

export const CLINIC_INFO: ClinicBranchInfo = {
  name: 'Kush Dental Clinic',
  branchName: 'Marathahalli Branch (Flagship)',
  isFlagship: true,
  addressLine: '1st Floor, 522, near Ironhill Restaurant, Kaveri Layout, Marathahalli Village',
  locality: 'Marathahalli',
  city: 'Bengaluru',
  state: 'Karnataka',
  postalCode: '560037',
  country: 'India',
  countryCode: 'IN',
  formattedAddress: '1st Floor, 522, near Ironhill Restaurant, Kaveri Layout, Marathahalli Village, Marathahalli, Bengaluru, Karnataka 560037, India',
  phone: '9341131921',
  phoneFormatted: '+91 93411 31921',
  email: 'bhdental23@gmail.com',
  mapCid: '7528605759430659023',
  mapUrl: 'https://www.google.com/maps?cid=7528605759430659023',
  mapEmbedUrl: 'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d1153.0789488490495!2d77.69586481959116!3d12.95143335619798!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x3bae12787798874b%3A0x687afb0cc8d30bcf!2sKush%20Dental%20Clinic!5e1!3m2!1sen!2sin!4v1791321853313!5m2!1sen!2sin'
};

