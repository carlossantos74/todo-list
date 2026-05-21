import type { FastifyReply, FastifyRequest } from "fastify";
import { getLiveness, getReadiness } from "../services/health.service";

export async function liveness(_req: FastifyRequest, reply: FastifyReply) {
  return reply.send(getLiveness());
}

export async function readiness(_req: FastifyRequest, reply: FastifyReply) {
  const result = await getReadiness();
  return reply.code(result.status === "ok" ? 200 : 503).send(result);
}
