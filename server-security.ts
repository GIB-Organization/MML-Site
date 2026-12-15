/**
 * Request checks for the server-side rendering server (VULN-070, NEW-006).
 *
 * The page URL handed to the renderer used to be built from whatever `Host` header the request carried, which lets a caller steer
 * server-side requests and generated absolute URLs. The renderer is now only given a host from an allowlist.
 */

export interface HostPolicy {
  /** Lower-case host names without port. Never contains the local names (see `localHostsAlways`). */
  readonly allowed: ReadonlySet<string>;
  /** False means no public host was configured: the check only warns (see `describeHostPolicy`). */
  readonly enforced: boolean;
  /**
   * NEW-006: the local names (localhost, 127.0.0.1, [::1]) are accepted for any peer only when this is true (not production).
   * In production they are accepted only when the TCP peer itself is a loopback address.
   */
  readonly localHostsAlways: boolean;
}

/** Names the server may be reached by on the machine itself: health checks and a proxy that does not forward the original Host. */
const LOCAL_HOSTS: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '[::1]']);

/** True for the loopback addresses of a TCP peer (IPv4, IPv6, IPv4-mapped IPv6). */
export function isLoopbackAddress(address: string | undefined): boolean {
  if (!address) return false;
  const a = address.toLowerCase();
  return a === '::1' || /^(::ffff:)?127(\.\d{1,3}){3}$/.test(a);
}

/** "mml.example, www.mml.example" -> ["mml.example", "www.mml.example"]. Anything that is not a plain host name is dropped. */
export function parseHosts(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter((h) => /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(h));
}

/**
 * @param configured the `SSR_ALLOWED_HOSTS` setting (comma separated), which replaces the defaults when present
 * @param defaults hosts known from the build (may be empty)
 * @param nodeEnv NODE_ENV; in production the local names are only accepted from a loopback TCP peer (NEW-006)
 */
export function buildHostPolicy(
  configured: string | undefined,
  defaults: string[],
  nodeEnv: string | undefined = process.env['NODE_ENV'],
): HostPolicy {
  const fromConfig = parseHosts(configured);
  const publicHosts = fromConfig.length > 0 ? fromConfig : defaults.map((h) => h.toLowerCase());
  return {
    allowed: new Set(publicHosts),
    enforced: publicHosts.length > 0,
    localHostsAlways: nodeEnv !== 'production',
  };
}

/**
 * The host name (no port) of a Host header, lower-cased, or null when the header is missing, repeated, or not a plain host.
 * Repeated headers arrive joined or as an array; both are refused.
 */
export function normaliseHost(header: string | string[] | undefined): string | null {
  if (typeof header !== 'string') return null;
  const value = header.trim().toLowerCase();
  if (value.length === 0 || value.length > 255) return null;

  const match = /^(\[[0-9a-f:.]+\]|[a-z0-9]([a-z0-9.-]*[a-z0-9])?)(:\d{1,5})?$/.exec(value);
  return match ? match[1] : null;
}

/** @param peerAddress the TCP peer address (socket.remoteAddress, not the forwarded client address) */
export function isHostAllowed(policy: HostPolicy, header: string | string[] | undefined, peerAddress?: string): boolean {
  const host = normaliseHost(header);
  if (host === null) return false;
  if (!policy.enforced) return true;
  if (policy.allowed.has(host)) return true;
  return LOCAL_HOSTS.has(host) && (policy.localHostsAlways || isLoopbackAddress(peerAddress));
}

/** One line for the start-up log. */
export function describeHostPolicy(policy: HostPolicy): string {
  return policy.enforced
    ? `Host header restricted to: ${[...policy.allowed].join(', ')} (local names ${policy.localHostsAlways ? 'accepted' : 'only from a loopback peer'})`
    : 'WARNING: SSR_ALLOWED_HOSTS is not set, so any Host header is accepted. Set it to the public host names of this site.';
}

/** Response headers that are safe for every page. HSTS and the Content-Security-Policy are added by `securityMiddleware`. */
export const securityHeaders: Readonly<Record<string, string>> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
};

/** NEW-006: HSTS is sent only on secure requests (see `securityMiddleware`). */
export const HSTS_VALUE = 'max-age=31536000; includeSubDomains';

export type CspMode = 'report-only' | 'enforce';

/** `CSP_MODE=enforce` enforces the policy; anything else (or unset) only reports violations. */
export function parseCspMode(value: string | undefined): CspMode {
  return value?.trim().toLowerCase() === 'enforce' ? 'enforce' : 'report-only';
}

function originOf(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.origin : null;
  } catch {
    return null;
  }
}

/**
 * The Content-Security-Policy (NEW-006), built from the build's own environment.
 *
 * 'unsafe-inline' is allowed in script-src because Angular's server rendering (critical CSS inlining) emits an inline
 * `onload` handler on the deferred stylesheet link and the SSR output carries inline bootstrap code; removing it needs a
 * per-response nonce (ngCspNonce) and is a follow-up. 'unsafe-inline' in style-src is needed by PrimeNG and Angular, which
 * set inline styles. No 'unsafe-eval'. The report-only default exists to find anything else before enforcing.
 */
export function buildCsp(opts: { apiUrl: string; hyperpayUrl: string }): string {
  const api = originOf(opts.apiUrl);
  const pay = originOf(opts.hyperpayUrl);
  const list = (...v: (string | null)[]) => v.filter((x): x is string => !!x).join(' ');
  const cdn = 'https://cdn.jsdelivr.net'; // Bootstrap RTL stylesheet (index.html, LayoutStyleDir)
  return [
    "default-src 'self'",
    `script-src ${list("'self'", "'unsafe-inline'", pay)}`,
    `style-src ${list("'self'", "'unsafe-inline'", cdn, pay)}`,
    `img-src ${list("'self'", 'data:', 'blob:', api, pay)}`,
    `font-src ${list("'self'", 'data:', cdn)}`,
    `connect-src ${list("'self'", api, pay)}`,
    `frame-src ${list("'self'", pay, 'https://www.google.com')}`, // google: contact page map embed
    `form-action ${list("'self'", pay)}`,
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/** `TRUST_PROXY_HOPS=1` for one reverse proxy in front. Unset or invalid: the proxy headers are not trusted. */
export function parseTrustProxyHops(value: string | undefined): number | null {
  if (value === undefined || !/^\d{1,2}$/.test(value.trim())) return null;
  const hops = Number(value.trim());
  return hops > 0 ? hops : null;
}

export interface SecurityOptions {
  /** Content-Security-Policy value; none means no CSP header. */
  csp?: string;
  cspMode?: CspMode;
}

interface RequestLike {
  headers: { host?: string | string[] };
  /** Express: true for a TLS request, or when `trust proxy` is set and X-Forwarded-Proto is https. */
  secure?: boolean;
  socket?: { remoteAddress?: string };
}
interface ResponseLike {
  setHeader(name: string, value: string): unknown;
  status(code: number): { type(contentType: string): { send(body: string): unknown } };
}

/**
 * Express middleware: sets the fixed security headers on every response (HSTS only when the request is secure, so a plain
 * http health check or a proxy without `TRUST_PROXY_HOPS` never gets it) and refuses a request whose Host header is not
 * allowed before anything is rendered or served.
 */
export function securityMiddleware(policy: HostPolicy, options: SecurityOptions = {}) {
  const cspHeader = options.cspMode === 'enforce' ? 'Content-Security-Policy' : 'Content-Security-Policy-Report-Only';
  return (req: RequestLike, res: ResponseLike, next: () => void): void => {
    for (const [name, value] of Object.entries(securityHeaders)) res.setHeader(name, value);
    if (req.secure === true) res.setHeader('Strict-Transport-Security', HSTS_VALUE);
    if (options.csp) res.setHeader(cspHeader, options.csp);

    if (!isHostAllowed(policy, req.headers.host, req.socket?.remoteAddress)) {
      res.status(400).type('text/plain').send('Bad Request');
      return;
    }
    next();
  };
}

/**
 * Generic Express error handler (NEW-006): a failed render never shows a stack trace or the error text to the caller;
 * the details go to the server log only.
 */
export function errorHandler(log: (message: string, err: unknown) => void = (m, e) => console.error(m, e)) {
  return (
    err: unknown,
    req: { method?: string; path?: string },
    res: {
      headersSent: boolean;
      status(code: number): { type(contentType: string): { send(body: string): unknown } };
    },
    next: (err?: unknown) => void,
  ): void => {
    log(`SSR error on ${req.method ?? '?'} ${req.path ?? '?'}`, err);
    if (res.headersSent) {
      next(err); // too late to send a page: let Express close the connection
      return;
    }
    res.status(500).type('text/plain').send('Internal Server Error');
  };
}
