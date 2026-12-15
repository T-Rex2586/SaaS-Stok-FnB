import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  test: {
    environment: "node",
    globals: true,
    include: ["src/**/*.test.ts"],
    // Dummy URL hanya agar modul yang menyentuh lib/db/prisma bisa diimpor;
    // PrismaClient tidak membuka koneksi sampai query pertama.
    env: { DATABASE_URL: "postgresql://test:test@localhost:5432/test" },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
