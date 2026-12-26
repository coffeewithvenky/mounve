import type { CheckoutDetails } from "./types";

export const EMPTY_DETAILS: CheckoutDetails = { name: "", email: "", phone: "", line1: "", line2: "", city: "", state: "", postalCode: "" };

export const STATES = [
  "Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chandigarh", "Chhattisgarh",
  "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jammu and Kashmir",
  "Jharkhand", "Karnataka", "Kerala", "Ladakh", "Lakshadweep", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya",
  "Mizoram", "Nagaland", "Odisha", "Puducherry", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura",
  "Uttar Pradesh", "Uttarakhand", "West Bengal",
];

export type DetailErrors = Partial<Record<keyof CheckoutDetails, string>>;

/** The API applies the same rules; these explain them to the shopper first. */
export function checkDetails(d: CheckoutDetails): DetailErrors {
  const errors: DetailErrors = {};
  const length = (field: keyof CheckoutDetails, min: number, max: number, message: string) => {
    const size = d[field].trim().length;
    if (size < min) errors[field] = message;
    else if (size > max) errors[field] = `Please keep this under ${max} characters.`;
  };
  length("name", 2, 100, "Enter your full name.");
  length("line1", 5, 200, "Enter your house number and street.");
  length("line2", 0, 200, "");
  length("city", 2, 100, "Enter your town or city.");
  if (!STATES.includes(d.state)) errors.state = "Choose your state.";
  if (d.email.trim().length > 255 || !/^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(d.email.trim())) errors.email = "Enter an email address, like name@example.com.";
  const digits = d.phone.replace(/\D/g, "");
  if (!/^\+?[\d\s-]+$/.test(d.phone.trim()) || digits.length < 10 || digits.length > 13) errors.phone = "Enter a 10-digit phone number.";
  if (!/^[1-9]\d{5}$/.test(d.postalCode.trim())) errors.postalCode = "Enter your 6-digit PIN code.";
  return errors;
}
