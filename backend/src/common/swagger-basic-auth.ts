import type { RequestHandler } from 'express';
import { timingSafeEqual } from 'node:crypto';

export interface SwaggerDocsAuthOptions {
  username?: string;
  password?: string;
  isProduction: boolean;
  prefix: string;
}

function safeEqual(actual: string, expected: string): boolean {
  const actualBytes = Buffer.from(actual);
  const expectedBytes = Buffer.from(expected);
  if (actualBytes.length !== expectedBytes.length) return false;
  return timingSafeEqual(actualBytes, expectedBytes);
}

function isSwaggerPath(path: string, prefix: string): boolean {
  const base = `/${prefix.replace(/^\/+|\/+$/g, '')}/docs`;
  return path === base || path.startsWith(`${base}/`) || path === `${base}-json` || path === `${base}-yaml`;
}

/** Protect Swagger UI and its generated OpenAPI documents, including direct API access. */
export function createSwaggerDocsGuard(options: SwaggerDocsAuthOptions): RequestHandler {
  const username = options.username?.trim() || '';
  const password = options.password || '';
  const configured = Boolean(username && password);
  const partiallyConfigured = Boolean(username) !== Boolean(password);

  return (req, res, next) => {
    if (!isSwaggerPath(req.path, options.prefix)) return next();

    // Never accidentally publish docs in production when secrets are absent or incomplete.
    if (partiallyConfigured || (!configured && options.isProduction)) return res.sendStatus(404);
    // Keep the local developer experience convenient when no credentials are configured.
    if (!configured) return next();

    const match = /^Basic\s+([A-Za-z0-9+/]+={0,2})$/i.exec(req.headers.authorization || '');
    if (match) {
      try {
        const decoded = Buffer.from(match[1], 'base64').toString('utf8');
        const separator = decoded.indexOf(':');
        if (separator > 0) {
          const userMatches = safeEqual(decoded.slice(0, separator), username);
          const passwordMatches = safeEqual(decoded.slice(separator + 1), password);
          if (userMatches && passwordMatches) return next();
        }
      } catch {
        // Malformed credentials are treated exactly like missing credentials.
      }
    }

    res.setHeader('WWW-Authenticate', 'Basic realm="SARI CMS API documentation", charset="UTF-8"');
    return res.sendStatus(401);
  };
}
