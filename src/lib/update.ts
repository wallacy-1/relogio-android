const REPO = 'wallacy-1/relogio-android';

export type Release = { version: string; notes: string[]; url: string; sha256: string; size: number };

/** -1, 0 ou 1 comparando "1.10.0" com "1.9.2" número a número. */
export function compareVersions(a: string, b: string) {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return Math.sign(d);
  }
  return 0;
}

type GhAsset = { name: string; browser_download_url: string; size: number; digest?: string | null };

export async function fetchLatestRelease(): Promise<Release | null> {
  const ctrl = new AbortController();
  const timeout = setTimeout(() => ctrl.abort(), 10_000);
  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    const json: { tag_name: string; body?: string; assets: GhAsset[] } = await res.json();
    const apk = json.assets.find((a) => a.name.endsWith('.apk'));
    if (!apk) return null;
    const notes = (json.body ?? '')
      .split(/\r?\n/)
      .filter((l) => /^\s*[*-]\s+/.test(l))
      .map((l) => l.replace(/^\s*[*-]\s+/, '').trim());
    return {
      version: json.tag_name.replace(/^v/i, ''),
      notes,
      url: apk.browser_download_url,
      sha256: apk.digest?.startsWith('sha256:') ? apk.digest.slice(7) : '',
      size: apk.size,
    };
  } finally {
    clearTimeout(timeout);
  }
}
