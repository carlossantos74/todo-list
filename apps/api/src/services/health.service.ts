import { pingDatabase } from "../repositories/health.repository";

export interface LivenessResult {
  status: "ok";
  uptime: number;
}

export interface ReadinessResult {
  status: "ok" | "error";
  checks: { database: "up" | "down" };
}

export function getLiveness(): LivenessResult {
  return { status: "ok", uptime: process.uptime() };
}

export async function getReadiness(): Promise<ReadinessResult> {
  try {
    await pingDatabase();
    return { status: "ok", checks: { database: "up" } };
  } catch {
    return { status: "error", checks: { database: "down" } };
  }
}
