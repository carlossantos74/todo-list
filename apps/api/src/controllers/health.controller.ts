import type { FastifyReply, FastifyRequest } from "fastify";
import { getLiveness } from "../services/health.service";

export async function liveness(_req: FastifyRequest, reply: FastifyReply) {
  return reply.send(getLiveness());
}
