const dns = require('node:dns');
const net = require('node:net');
const { execFileSync } = require('node:child_process');

const isLoopbackDns = (server) => {
  const normalized = String(server || '').trim().toLowerCase();
  return (
    normalized === '127.0.0.1' ||
    normalized === '::1' ||
    normalized === '::ffff:127.0.0.1' ||
    normalized.startsWith('127.')
  );
};

const discoverWindowsDnsServers = () => {
  if (process.platform !== 'win32') {
    return [];
  }

  try {
    const output = execFileSync('netsh', ['interface', 'ip', 'show', 'dnsservers'], {
      encoding: 'utf8',
      timeout: 3000,
      windowsHide: true,
    });
    const candidates = output.match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g) || [];
    const valid = candidates.filter(
      (ip) => net.isIP(ip) === 4 && !isLoopbackDns(ip) && ip !== '0.0.0.0'
    );
    return [...new Set(valid)];
  } catch {
    return [];
  }
};

/**
 * Configure Node's DNS servers for SRV lookups when an explicit DNS_SERVERS
 * override is provided or when Windows Node falls back to loopback-only (127.0.0.1).
 */
const configureDns = () => {
  const configured = (process.env.DNS_SERVERS || '')
    .split(',')
    .map((item) => item.trim())
    .filter((item) => net.isIP(item) !== 0);

  if (configured.length > 0) {
    dns.setServers(configured);
    return { applied: true, source: 'env', servers: dns.getServers() };
  }

  const current = dns.getServers();
  const hasUsableServer = current.some((server) => !isLoopbackDns(server));
  if (hasUsableServer) {
    return { applied: false, source: 'system', servers: current };
  }

  const discovered = discoverWindowsDnsServers();
  if (discovered.length > 0) {
    dns.setServers(discovered);
    return { applied: true, source: 'windows-netsh', servers: dns.getServers() };
  }

  return { applied: false, source: 'fallback', servers: current };
};

module.exports = { configureDns, discoverWindowsDnsServers };
