import { describe, expect, it } from "vitest";
import { detectFileMime } from "./fileType.js";

describe("file type detection", () => {
  it("detects PNG, JPEG, WebP, and PDF magic bytes and rejects HTML", () => {
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64",
    );
    expect(detectFileMime(png)).toBe("image/png");
    expect(detectFileMime(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(detectFileMime(Buffer.from("RIFF....WEBP"))).toBe("image/webp");
    expect(detectFileMime(Buffer.from("%PDF-1.4"))).toBe("application/pdf");
    expect(detectFileMime(Buffer.from("<html><script>alert(1)</script></html>"))).toBeNull();
  });
});
