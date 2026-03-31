// In-memory sliding-window rate limiter: 5 requests per 60 seconds per IP

const WINDOW_MS = 60_000;
const MAX_REQUESTS = 5;

const ipTimestamps = new Map<string, number[]>();

export function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const timestamps = (ipTimestamps.get(ip) ?? []).filter(t => now - t < WINDOW_MS);

  if (timestamps.length >= MAX_REQUESTS) {
    return false; // blocked
  }

  timestamps.push(now);
  ipTimestamps.set(ip, timestamps);
  return true; // allowed
}
