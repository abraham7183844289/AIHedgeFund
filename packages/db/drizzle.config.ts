import { defineConfig } from "drizzle-kit";

export default defineConfig({
  // Points at the compiled output (not src/) because drizzle-kit's loader
  // resolves ESM ".js" import specifiers as CJS require() calls, which
  // can't follow a raw .ts source tree using NodeNext-style ".js" imports.
  schema: "./dist/schema/index.js",
  out: "./migrations",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "postgresql://localhost:5432/arf_os_dev",
  },
});
