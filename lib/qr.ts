import QRCode from "qrcode";

// QR images for the dashboard (docs/02: `qrcode`, server side). Never imported by a public page.
// Medium error correction survives a crease or a beer ring on a printed card; the quiet zone is the
// standard four modules, so a phone finds the code on a busy background.
const OPTIONS = { errorCorrectionLevel: "M", margin: 4 } as const;

/** Inline SVG markup, black on white whatever the theme: a phone camera needs the contrast. */
export function qrSvg(url: string): Promise<string> {
  return QRCode.toString(url, { ...OPTIONS, type: "svg", color: { dark: "#000000", light: "#ffffff" } });
}

/** A PNG to download, large enough to print on a table stand without blur. */
export function qrPngDataUrl(url: string): Promise<string> {
  return QRCode.toDataURL(url, { ...OPTIONS, type: "image/png", width: 1024 });
}
