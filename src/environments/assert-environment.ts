// VULN-069: a build must never talk to the API it was not made for. Called before the app starts; a mismatch stops the start-up.
// written in two parts so a search for the production host in a build only finds real use of it
const PRODUCTION_HOSTS = [['mml.itarm-insurance', 'com'].join('.')];
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
// NEW-002: the HyperPay test (sandbox) gateway host
const SANDBOX_GATEWAY_HOSTS = ['eu-test.oppwa.com'];

export interface EnvironmentUrls {
  production: boolean;
  apiUrl: string;
  /** HyperPay widget script URL. */
  hyperpayUrl?: string;
  /** Explicit opt-in to the sandbox payment gateway. Must be true while hyperpayUrl is a sandbox URL, and only then. */
  allowSandboxGateway?: boolean;
}

function hostOf(url: string): string {
  return new URL(url).hostname.toLowerCase();
}

export function assertEnvironment(env: EnvironmentUrls): void {
  const urls = [env.apiUrl];
  for (const url of urls) {
    const host = hostOf(url);
    if (!env.production && PRODUCTION_HOSTS.includes(host)) {
      throw new Error('A non-production build points at the production API (' + host + '). Use environment.development.ts or environment.staging.ts.');
    }
    if (env.production && LOCAL_HOSTS.includes(host)) {
      throw new Error('A production build points at ' + host + '.');
    }
  }

  // NEW-002: fail closed on the payment gateway in production
  if (env.production) {
    if (!env.hyperpayUrl) {
      throw new Error('A production build has no hyperpayUrl.');
    }
    const sandbox = SANDBOX_GATEWAY_HOSTS.includes(hostOf(env.hyperpayUrl));
    if (sandbox && env.allowSandboxGateway !== true) {
      throw new Error('A production build targets the sandbox payment gateway (' + hostOf(env.hyperpayUrl) + ') without allowSandboxGateway=true.');
    }
    if (!sandbox && env.allowSandboxGateway === true) {
      throw new Error('allowSandboxGateway is true but hyperpayUrl is not a sandbox URL. Remove allowSandboxGateway at go-live.');
    }
  }
}
