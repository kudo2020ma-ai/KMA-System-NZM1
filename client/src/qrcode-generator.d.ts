// Minimal typings for `qrcode-generator` (only the API used in qr.tsx).
declare module "qrcode-generator" {
  interface QRCodeInstance {
    addData(data: string): void;
    make(): void;
    getModuleCount(): number;
    isDark(row: number, col: number): boolean;
  }
  function QRCode(typeNumber: number, errorCorrectionLevel: "L" | "M" | "Q" | "H"): QRCodeInstance;
  export default QRCode;
}
