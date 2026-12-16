import { describe, expect, it } from "vitest";
import {
  buildLinkFailReply,
  buildReceiptReply,
  guardTelegramSecret,
  generateLinkCode,
  normalizeLinkCode,
  parseTelegramCommand,
} from "@/domain/telegram/link";

describe("generateLinkCode / normalizeLinkCode", () => {
  it("8 karakter tanpa huruf ambigu", () => {
    for (let i = 0; i < 20; i += 1) {
      const code = generateLinkCode();
      expect(code).toHaveLength(8);
      expect(code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]+$/);
    }
  });

  it("menormalkan input pengguna (spasi, huruf kecil, tanda)", () => {
    expect(normalizeLinkCode(" ab12-cd34 ")).toBe("AB12CD34");
    expect(normalizeLinkCode(null)).toBe("");
  });
});

describe("parseTelegramCommand", () => {
  it("mengenali /start dengan kode (termasuk sufiks @bot)", () => {
    expect(parseTelegramCommand("/start AB12CD34")).toEqual({ kind: "start", code: "AB12CD34" });
    expect(parseTelegramCommand("/start@hppin_bot ab12cd34")).toEqual({
      kind: "start",
      code: "AB12CD34",
    });
    expect(parseTelegramCommand("/start")).toEqual({ kind: "start", code: null });
  });

  it("mengenali /unlink dan teks biasa", () => {
    expect(parseTelegramCommand("/unlink")).toEqual({ kind: "unlink" });
    expect(parseTelegramCommand("/putus")).toEqual({ kind: "unlink" });
    expect(parseTelegramCommand("halo")).toEqual({ kind: "none" });
    expect(parseTelegramCommand("/apa")).toEqual({ kind: "help" });
  });
});

describe("guardTelegramSecret", () => {
  it("hanya lolos bila sama persis & keduanya ada", () => {
    expect(guardTelegramSecret("rahasia", "rahasia")).toBe(true);
    expect(guardTelegramSecret("rahasia", "lain")).toBe(false);
    expect(guardTelegramSecret("rahasia-panjang", "rahasia")).toBe(false);
    expect(guardTelegramSecret(null, "rahasia")).toBe(false);
    expect(guardTelegramSecret("rahasia", "")).toBe(false);
  });
});

describe("balasan bot", () => {
  it("memuat tautan review & peringatan keyakinan rendah", () => {
    const text = buildReceiptReply({
      reviewUrl: "https://app.example.com/struk/abc/review",
      itemCount: 5,
      lowConfidenceCount: 2,
      supplierName: "Toko Segar",
    });
    expect(text).toContain("5 item");
    expect(text).toContain("Toko Segar");
    expect(text).toContain("2 item perlu dicek");
    expect(text).toContain("https://app.example.com/struk/abc/review");
  });

  it("pesan kegagalan kode menjelaskan langkah berikutnya", () => {
    expect(buildLinkFailReply("expired")).toContain("Buat kode baru");
    expect(buildLinkFailReply("chat_taken")).toContain("/unlink");
    expect(buildLinkFailReply("invalid")).toContain("/start KODE");
  });
});
