// environment.ts (default)
export const environment = {
    production: true,
    apiUrl: 'https://mml.itarm-insurance.com/api/v1',
    hyperpayShopperUrl: 'http://gib-v2.netlify.app/payment-status/',
    hyperpayUrl: 'https://eu-test.oppwa.com/v1/paymentWidgets.js?checkoutId=',
    // TODO(go-live): remove allowSandboxGateway and set hyperpayUrl to the live widget https://eu-prod.oppwa.com/v1/paymentWidgets.js?checkoutId=
    // (owner decision: assertEnvironment fails a production build that targets the sandbox gateway without this flag; check the backend HyperPay settings too).
    // Also replace hyperpayShopperUrl (still the old gib-v2.netlify.app address over http) with the real https return URL of this site.
    allowSandboxGateway: true,
  };
