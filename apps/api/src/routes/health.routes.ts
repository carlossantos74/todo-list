import type { FastifyInstance } from "fastify";
import { liveness } from "../controllers/health.controller";

export async function healthRoutes(app: FastifyInstance) {
  app.get("/health", liveness);
}
