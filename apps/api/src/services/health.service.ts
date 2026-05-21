export interface LivenessResult {
  status: "ok";
  uptime: number;
}

export function getLiveness(): LivenessResult {
  return { status: "ok", uptime: process.uptime() };
}
