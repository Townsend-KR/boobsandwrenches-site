// The private Vercel sandbox must use the approved SOCKS route. Local Codespaces
// tests keep their existing direct connection; no production mode is enabled here.
type ProxyOptions = { proxyHost: string; proxyPort: number; proxyUsername: string; proxyPassword: string };

export function qaProxyOptions(env: NodeJS.ProcessEnv): ProxyOptions | Record<string, never> {
  if (env.VERCEL_ENV !== "preview") return {};
  const raw = env.FIXIE_SOCKS_HOST;
  // Never expose parser exceptions (which can include the original credential).
  try {
    if (!raw || raw !== raw.trim() || /\s/.test(raw)) throw Error();
    const url = new URL(raw.includes("://") ? raw : "socks5://" + raw);
    const host = url.hostname.toLowerCase();
    const port = url.port ? Number(url.port) : 1080;
    if (!["socks5:", "socks5h:"].includes(url.protocol) ||
        !/^[a-z0-9-]+\.usefixie\.com$/.test(host) ||
        !url.username || !url.password || (url.pathname && url.pathname !== "/") ||
        url.search || url.hash || port !== 1080) throw Error();
    const username = decodeURIComponent(url.username);
    const password = decodeURIComponent(url.password);
    if (username !== "fixie" || !password || /[\x00-\x20\x7f]/.test(password)) throw Error();
    return {proxyHost:host,proxyPort:port,proxyUsername:username,proxyPassword:password};
  } catch {
    throw Error("QA Fixie SOCKS configuration missing or invalid");
  }
}
