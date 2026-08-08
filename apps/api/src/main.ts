import { createDatabase } from "@arf-os/db";
import { ClerkAuthProvider, type AuthProvider } from "@arf-os/auth";
import { buildServer } from "./server.js";
import { DevAuthProvider } from "./dev-auth-provider.js";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  throw new Error("DATABASE_URL is required.");
}

const clerkSecretKey = process.env.CLERK_SECRET_KEY;
const isProduction = process.env.NODE_ENV === "production";

if (isProduction && !clerkSecretKey) {
  throw new Error("CLERK_SECRET_KEY is required in production (CLAUDE.md 3.9/19: no unauthenticated production access).");
}

// DevAuthProvider is a fixed-shape fake -- never selected in production,
// regardless of what CLERK_SECRET_KEY is set to, so a misconfigured
// production deploy can't silently fall back to it.
const authProvider: AuthProvider =
  !isProduction && !clerkSecretKey ? new DevAuthProvider() : new ClerkAuthProvider(clerkSecretKey!);

if (authProvider instanceof DevAuthProvider) {
  console.warn("[apps/api] CLERK_SECRET_KEY not set -- using DevAuthProvider (local development only, never valid in production).");
}

const { db } = createDatabase(DATABASE_URL);
const corsOrigins = (process.env.CORS_ORIGINS ?? "http://localhost:3000").split(",");

const app = await buildServer({ db, authProvider, corsOrigins });

const port = Number(process.env.PORT ?? 4000);
await app.listen({ port, host: "0.0.0.0" });
