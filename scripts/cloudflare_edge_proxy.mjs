import net from "node:net";

const rawProxy = process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy;
if (!rawProxy) throw new Error("Cloudflare edge proxy requires HTTP_PROXY or HTTPS_PROXY");

const proxy = new URL(rawProxy);
if (proxy.protocol !== "http:") throw new Error(`Unsupported proxy protocol: ${proxy.protocol}`);

const proxyPort = Number(proxy.port || 80);
const authorization = proxy.username
  ? `Proxy-Authorization: Basic ${Buffer.from(`${decodeURIComponent(proxy.username)}:${decodeURIComponent(proxy.password)}`).toString("base64")}\r\n`
  : "";
const listeners = [
  { port: 17844, target: "region1.v2.argotunnel.com" },
  { port: 17845, target: "region1.v2.argotunnel.com" },
  { port: 17846, target: "region2.v2.argotunnel.com" },
  { port: 17847, target: "region2.v2.argotunnel.com" },
];

function tunnel(client, target) {
  const upstream = net.connect(proxyPort, proxy.hostname);
  let header = Buffer.alloc(0);
  let connected = false;

  const close = () => {
    client.destroy();
    upstream.destroy();
  };

  client.setNoDelay(true);
  upstream.setNoDelay(true);
  upstream.setTimeout(12_000, close);
  client.once("error", () => upstream.destroy());
  upstream.once("error", () => client.destroy());
  upstream.once("connect", () => {
    upstream.write(
      `CONNECT ${target}:7844 HTTP/1.1\r\nHost: ${target}:7844\r\n${authorization}\r\n`,
    );
  });
  upstream.on("data", function readHeader(chunk) {
    if (connected) return;
    header = Buffer.concat([header, chunk]);
    if (header.byteLength > 16_384) return close();
    const end = header.indexOf("\r\n\r\n");
    if (end < 0) return;
    if (!/^HTTP\/1\.[01] 200/m.test(header.toString("latin1", 0, end))) return close();

    connected = true;
    upstream.off("data", readHeader);
    upstream.setTimeout(0);
    const remaining = header.subarray(end + 4);
    if (remaining.byteLength) client.write(remaining);
    client.pipe(upstream).pipe(client);
  });
}

const servers = listeners.map(({ port, target }) => {
  const server = net.createServer((client) => tunnel(client, target));
  server.on("error", (error) => {
    console.error(`[edge-proxy:${port}]`, error);
    process.exitCode = 1;
  });
  server.listen(port, "127.0.0.1");
  return server;
});

Promise.all(servers.map((server) => new Promise((resolve) => server.once("listening", resolve)))).then(() => {
  console.log(`[edge-proxy] listening on ${listeners.map(({ port }) => `127.0.0.1:${port}`).join(", ")}`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    Promise.all(servers.map((server) => new Promise((resolve) => server.close(resolve)))).then(() => process.exit(0));
  });
}
