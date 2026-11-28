// إعلان أنواع لوحدة التشفير JS المشتركة (api/mrg-crypto.js).
declare module "../../api/mrg-crypto" {
  export function hashPassword(password: string): string;
  export function verifyPassword(stored: string, candidate: string): boolean;
}
