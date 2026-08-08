import Fastify, { type FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import type { Database } from "@arf-os/db";
import type { AuthProvider } from "@arf-os/auth";
import { toProblemDetails } from "./problem-details.js";
import { registerCampaignRoutes } from "./routes/campaigns.js";
import { registerStrategyRoutes } from "./routes/strategies.js";
import { registerBacktestRunRoutes } from "./routes/backtest-runs.js";
import { registerValidationReportRoutes } from "./routes/validation-reports.js";
import { registerTradingViewVerificationRoutes } from "./routes/tradingview-verifications.js";
import { registerForwardDeploymentRoutes } from "./routes/forward-deployments.js";
import { registerWebhookRoutes } from "./routes/webhooks.js";
import { registerPracticeRoutes } from "./routes/practice.js";
import { registerPortfolioRoutes } from "./routes/portfolio.js";

export interface BuildServerOptions {
  db: Database;
  authProvider: AuthProvider;
  /** Origins allowed to call this API cross-origin -- apps/web's dev/prod origin. */
  corsOrigins: string[];
}

/**
 * CLAUDE.md section 17.1: route handlers stay thin (registerXRoutes files);
 * this factory only wires cross-cutting concerns (CORS, the problem-
 * details error handler, health check) and is exported (not just called
 * from main.ts) so tests can build a server against a real test database
 * without binding a port.
 */
export async function buildServer(options: BuildServerOptions): Promise<FastifyInstance> {
  const app = Fastify({ logger: true });

  await app.register(cors, { origin: options.corsOrigins });

  app.setErrorHandler((error, request, reply) => {
    const problem = toProblemDetails(request, reply, error);
    reply.type("application/problem+json").send(problem);
  });

  app.get("/health", async () => ({ status: "ok" }));

  registerCampaignRoutes(app, options.db, options.authProvider);
  registerStrategyRoutes(app, options.db, options.authProvider);
  registerBacktestRunRoutes(app, options.db, options.authProvider);
  registerValidationReportRoutes(app, options.db, options.authProvider);
  registerTradingViewVerificationRoutes(app, options.db, options.authProvider);
  registerForwardDeploymentRoutes(app, options.db, options.authProvider);
  registerWebhookRoutes(app, options.db);
  registerPracticeRoutes(app, options.db, options.authProvider);
  registerPortfolioRoutes(app, options.db, options.authProvider);

  return app;
}
