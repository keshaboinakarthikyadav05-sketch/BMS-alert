const SENSITIVE_KEY_RE =
  /(password|passwordConfirm|token|authorization|secret|apiKey|superuserPassword|vapidPrivateKey|cookie)/i;

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[Truncated]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    if (value.startsWith('Bearer ')) {
      return 'Bearer [REDACTED]';
    }
    return value.length > 500 ? `${value.slice(0, 500)}…` : value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizeValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_RE.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = sanitizeValue(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

export function logInfo(message: string, meta?: Record<string, unknown>): void {
  const entry = {
    level: 'info',
    time: new Date().toISOString(),
    message,
    ...(meta ? { meta: sanitizeValue(meta) } : {}),
  };
  console.log(JSON.stringify(entry));
}

export function logWarn(message: string, meta?: Record<string, unknown>): void {
  const entry = {
    level: 'warn',
    time: new Date().toISOString(),
    message,
    ...(meta ? { meta: sanitizeValue(meta) } : {}),
  };
  console.warn(JSON.stringify(entry));
}

export function logError(message: string, meta?: Record<string, unknown>): void {
  const entry = {
    level: 'error',
    time: new Date().toISOString(),
    message,
    ...(meta ? { meta: sanitizeValue(meta) } : {}),
  };
  console.error(JSON.stringify(entry));
}
