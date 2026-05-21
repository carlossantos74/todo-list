import type { FastifyInstance } from "fastify";
import { liveness, readiness } from "../controllers/health.controller";

export async function healthRoutes(app: FastifyInstance) {
  app.get("/health", liveness);
  app.get("/health/ready", readiness);
}
