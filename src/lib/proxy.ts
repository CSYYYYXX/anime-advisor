import "server-only";

import { EnvHttpProxyAgent, setGlobalDispatcher } from "undici";

let configured = false;

export function configureEnvironmentProxy(): void {
  if (configured) return;
  configured = true;
  if (process.env.http_proxy || process.env.https_proxy || process.env.HTTP_PROXY || process.env.HTTPS_PROXY) {
    setGlobalDispatcher(new EnvHttpProxyAgent());
  }
}
