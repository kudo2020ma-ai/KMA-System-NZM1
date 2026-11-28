// إعلان أنواع لوحدة التشفير JS المشتركة (api/nzm1-crypto.js).
declare module "../../api/nzm1-crypto" {
  export function hashPassword(password: string): string;
  export function verifyPassword(stored: string, candidate: string): boolean;
}
