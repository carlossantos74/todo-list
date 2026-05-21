import Fastify, { type FastifyInstance } from "fastify";
import { dbPlugin } from "./plugins/db";
import { registerRoutes } from "./routes";

export function buildApp(): FastifyInstance {
  const app = Fastify({ logger: true });

  app.register(dbPlugin);
  app.register(registerRoutes);

  return app;
}
