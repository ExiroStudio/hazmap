import { describe, expect, it } from "vitest";
import { detectImageMimeFromMagicBytes } from "./uploads";

describe("image magic bytes detection", () => {
  it("accepts JPEG, PNG, and WebP magic bytes and rejects arbitrary files", () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const webp = Buffer.from("RIFF1234WEBP");
    const fakePdf = Buffer.from("%PDF-1.7-fake");

    expect(detectImageMimeFromMagicBytes(jpeg)).toBe("image/jpeg");
    expect(detectImageMimeFromMagicBytes(png)).toBe("image/png");
    expect(detectImageMimeFromMagicBytes(webp)).toBe("image/webp");
    expect(detectImageMimeFromMagicBytes(fakePdf)).toBeNull();
  });
});
