import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { EnvHttpProxyAgent, setGlobalDispatcher } from "undici";

if (process.env.http_proxy || process.env.https_proxy || process.env.HTTP_PROXY || process.env.HTTPS_PROXY) {
  setGlobalDispatcher(new EnvHttpProxyAgent());
}

const root = path.resolve(import.meta.dirname, "..");
const config = parseEnvFile(path.join(root, "cf.md"));
const apiToken = required(config, "CF_API_TOKEN");
const accountId = required(config, "CF_ACCOUNT_ID");
const hostname = required(config, "CF_HOSTNAME").toLowerCase();
const tunnelName = config.CF_TUNNEL_NAME || "anime-advisor";
const service = config.CF_SERVICE_URL || "http://127.0.0.1:3001";
const zoneName = config.CF_ZONE_NAME || hostname.split(".").slice(-2).join(".");

if (!hostname.endsWith(`.${zoneName}`)) throw new Error(`${hostname} is not under ${zoneName}`);
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(service)) {
  throw new Error("CF_SERVICE_URL must be a local HTTP origin");
}

const headers = {
  Authorization: `Bearer ${apiToken}`,
  "Content-Type": "application/json",
};

async function cloudflare(endpoint, init = {}) {
  const response = await fetch(`https://api.cloudflare.com/client/v4${endpoint}`, {
    ...init,
    headers: { ...headers, ...init.headers },
  });
  const body = await response.json();
  if (!response.ok || !body.success) {
    const detail = (body.errors || []).map((error) => `${error.code}: ${error.message}`).join("; ");
    throw new Error(`Cloudflare ${init.method || "GET"} ${endpoint} failed (${response.status}): ${detail}`);
  }
  return body.result;
}

const zones = await cloudflare(
  `/zones?name=${encodeURIComponent(zoneName)}&account.id=${encodeURIComponent(accountId)}`,
);
if (zones.length !== 1) throw new Error(`Expected one ${zoneName} zone, found ${zones.length}`);
const zoneId = zones[0].id;

const existingTunnels = await cloudflare(
  `/accounts/${encodeURIComponent(accountId)}/cfd_tunnel?is_deleted=false&name=${encodeURIComponent(tunnelName)}`,
);
let tunnel = existingTunnels.find((item) => item.name === tunnelName);
let tunnelCreated = false;
if (!tunnel) {
  tunnel = await cloudflare(`/accounts/${encodeURIComponent(accountId)}/cfd_tunnel`, {
    method: "POST",
    body: JSON.stringify({
      name: tunnelName,
      config_src: "cloudflare",
      tunnel_secret: crypto.randomBytes(32).toString("base64"),
    }),
  });
  tunnelCreated = true;
}

await cloudflare(
  `/accounts/${encodeURIComponent(accountId)}/cfd_tunnel/${encodeURIComponent(tunnel.id)}/configurations`,
  {
    method: "PUT",
    body: JSON.stringify({
      config: {
        ingress: [
          { hostname, service },
          { service: "http_status:404" },
        ],
        "warp-routing": { enabled: false },
      },
    }),
  },
);

const target = `${tunnel.id}.cfargotunnel.com`;
const records = await cloudflare(
  `/zones/${encodeURIComponent(zoneId)}/dns_records?name=${encodeURIComponent(hostname)}`,
);
let dnsRecord = records.find((record) => record.type === "CNAME");
if (records.length && !dnsRecord) {
  throw new Error(`${hostname} already has a non-CNAME DNS record; refusing to replace it`);
}
const dnsBody = JSON.stringify({
  type: "CNAME",
  name: hostname,
  content: target,
  proxied: true,
  ttl: 1,
  comment: "Anime Advisor Cloudflare Tunnel",
});
if (dnsRecord) {
  dnsRecord = await cloudflare(
    `/zones/${encodeURIComponent(zoneId)}/dns_records/${encodeURIComponent(dnsRecord.id)}`,
    { method: "PUT", body: dnsBody },
  );
} else {
  dnsRecord = await cloudflare(`/zones/${encodeURIComponent(zoneId)}/dns_records`, {
    method: "POST",
    body: dnsBody,
  });
}

const tunnelToken = await cloudflare(
  `/accounts/${encodeURIComponent(accountId)}/cfd_tunnel/${encodeURIComponent(tunnel.id)}/token`,
);
const tokenPath = path.join(root, "data", "cloudflared-token");
fs.mkdirSync(path.dirname(tokenPath), { recursive: true });
fs.writeFileSync(tokenPath, `${tunnelToken}\n`, { mode: 0o600 });
fs.chmodSync(tokenPath, 0o600);
fs.writeFileSync(
  path.join(root, "data", "cloudflare-tunnel.json"),
  `${JSON.stringify(
    {
      accountId,
      zoneId,
      tunnelId: tunnel.id,
      tunnelName,
      hostname,
      service,
      dnsRecordId: dnsRecord.id,
      configuredAt: new Date().toISOString(),
    },
    null,
    2,
  )}\n`,
  { mode: 0o600 },
);

console.log(
  JSON.stringify(
    {
      tunnel: { id: tunnel.id, name: tunnelName, created: tunnelCreated },
      dns: { hostname, target, proxied: dnsRecord.proxied },
      service,
      tokenFile: tokenPath,
    },
    null,
    2,
  ),
);

function parseEnvFile(file) {
  const values = {};
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!match) continue;
    values[match[1]] = match[2].replace(/^['"]|['"]$/g, "");
  }
  return values;
}

function required(values, key) {
  if (!values[key]) throw new Error(`${key} is required in cf.md`);
  return values[key];
}
