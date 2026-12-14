import QRCode from "qrcode";

export function buildZoneQrUrl(appUrl: string, slug: string): string {
  const base = appUrl.replace(/\/+$/, "");
  return `${base}/z/${encodeURIComponent(slug)}`;
}

export async function generateZoneQrDataUrl(appUrl: string, slug: string): Promise<string> {
  const targetUrl = buildZoneQrUrl(appUrl, slug);
  return QRCode.toDataURL(targetUrl, {
    width: 320,
    margin: 2,
    errorCorrectionLevel: "M",
    color: {
      dark: "#111827",
      light: "#FFFFFF",
    },
  });
}

export async function generateZoneQrMatrix(
  appUrl: string,
  slug: string
): Promise<{ url: string; size: number; data: Uint8Array }> {
  const url = buildZoneQrUrl(appUrl, slug);
  const qr = QRCode.create(url, { errorCorrectionLevel: "M" });
  return {
    url,
    size: qr.modules.size,
    data: qr.modules.data,
  };
}
