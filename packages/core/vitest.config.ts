import { existsSync } from "node:fs";
import { defineConfig } from "vitest/config";

// Usa el .env de la raíz si existe (solo para leer TEST_DATABASE_URL).
if (existsSync("../../.env")) process.loadEnvFile("../../.env");

const TEST_DB = process.env.TEST_DATABASE_URL ?? "postgres://postgres@localhost:5432/librovivo_test";

export default defineConfig({
  test: {
    globalSetup: ["./test/global-setup.ts"],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
    env: {
      DATABASE_URL: TEST_DB,
      TEST_DATABASE_URL: TEST_DB,
      AI_TEXT_PROVIDER: "mock",
      AI_REAL_BOOKS_ENABLED: "false",
      ADS_MODE: "mock",
      TRANSCRIPTION_PROVIDER: "mock",
    },
  },
});
