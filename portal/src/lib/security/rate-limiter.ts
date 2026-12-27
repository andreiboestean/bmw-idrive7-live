interface RateLimitRecord {
  timestamps: number[];
}

const rateLimitMap = new Map<string, RateLimitRecord>();

const READ_MAX_REQUESTS = parseInt(process.env.API_RATE_LIMIT_READ_MAX || "90", 10);
const WRITE_MAX_REQUESTS = parseInt(process.env.API_RATE_LIMIT_WRITE_MAX || "30", 10);
const WINDOW_MS = parseInt(process.env.API_RATE_LIMIT_WINDOW_MS || "60000", 10); // 1 minute

export interface RateLimitResult {
  success: boolean;
  limit: number;
  remaining: number;
  reset: number;
}

export function checkRateLimit(ip: string, method = "GET"): RateLimitResult {
  const isRead = method === "GET" || method === "HEAD" || method === "OPTIONS";
  const maxReqs = isRead ? READ_MAX_REQUESTS : WRITE_MAX_REQUESTS;
  const bucketKey = `${isRead ? "r" : "w"}:${ip}`;
  const now = Date.now();
  const windowStart = now - WINDOW_MS;

  const record = rateLimitMap.get(bucketKey) || { timestamps: [] };
  const validTimestamps = record.timestamps.filter((t) => t > windowStart);

  if (validTimestamps.length >= maxReqs) {
    const oldestTimestamp = validTimestamps[0];
    const resetTime = Math.ceil((oldestTimestamp + WINDOW_MS - now) / 1000);

    return {
      success: false,
      limit: maxReqs,
      remaining: 0,
      reset: Math.max(1, resetTime),
    };
  }

  validTimestamps.push(now);
  rateLimitMap.set(bucketKey, { timestamps: validTimestamps });

  if (rateLimitMap.size > 5000) {
    for (const [key, value] of rateLimitMap.entries()) {
      if (value.timestamps.every((t) => t <= windowStart)) {
        rateLimitMap.delete(key);
      }
    }
  }

  return {
    success: true,
    limit: maxReqs,
    remaining: maxReqs - validTimestamps.length,
    reset: Math.ceil(WINDOW_MS / 1000),
  };
}
