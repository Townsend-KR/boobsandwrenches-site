// Fixed diagnostic categories only. Never return an exception message, stack,
// URI, hostname, token, query, error payload or any other provider text.
type Category = "proxy-auth" | "db-auth" | "db-permission" | "dependency" |
  "dns" | "tls" | "network-timeout" | "network" | "server-selection" | "unknown";

export function atlasFailureCategory(error: unknown): Category {
  const pending = [error];
  const seen = new Set<unknown>();
  const found = new Set<Category>();
  while (pending.length && seen.size < 32) {
    const value = pending.shift();
    if (!value || typeof value !== "object" || seen.has(value)) continue;
    seen.add(value);
    const e = value as Record<string, unknown>;
    const message = typeof e.message === "string" ? e.message.toLowerCase() : "";
    const code = e.code;
    const name = e.name;
    if (/socks.*(auth|credential)|proxy.*(auth|credential)|no acceptable authentication/.test(message)) found.add("proxy-auth");
    if (code === 18 || code === 8000 || /bad auth|authentication failed|auth failed/.test(message)) found.add("db-auth");
    if (code === 13 || /not authorized|unauthorized/.test(message)) found.add("db-permission");
    if (name === "MongoMissingDependencyError" || code === "MODULE_NOT_FOUND" || code === "ERR_MODULE_NOT_FOUND") found.add("dependency");
    if (["ENOTFOUND","EAI_AGAIN","ENODATA","ESERVFAIL"].includes(String(code)) || /querysrv|querytxt|getaddrinfo/.test(message)) found.add("dns");
    if (typeof code === "string" && /^(ERR_TLS_|CERT_|UNABLE_TO_VERIFY_)/.test(code) || /certificate|tls handshake|ssl handshake/.test(message)) found.add("tls");
    if (name === "MongoNetworkTimeoutError" || code === "ETIMEDOUT" || /timed out|timeout/.test(message)) found.add("network-timeout");
    if (name === "MongoNetworkError" || ["ECONNREFUSED","ECONNRESET","EHOSTUNREACH","ENETUNREACH"].includes(String(code))) found.add("network");
    if (name === "MongoServerSelectionError") found.add("server-selection");
    pending.push(e.cause, e.reason, e.error);
    if (e.servers instanceof Map) for (const server of e.servers.values()) pending.push(server);
  }
  for (const category of ["proxy-auth","db-auth","db-permission","dependency","dns","tls","network-timeout","network","server-selection"] as const) {
    if (found.has(category)) return category;
  }
  return "unknown";
}
