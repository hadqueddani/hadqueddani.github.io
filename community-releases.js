const repository = "hadqueddani/yarm";
export const releasesUrl = `https://github.com/${repository}/releases`;
const apiRoot = `https://api.github.com/repos/${repository}`;
const originalTag = /^Levels_OF(?:_\d+(?:\.\d+){1,3})?$/;
const collectionTag = /^niveles-.+$/i;

export const platforms = Object.freeze({
  "windows-x64": "Windows x64",
  android: "Android",
  "linux-x64": "Linux x64",
  macos: "macOS",
  portable: "Multiplataforma",
  original: "Plataforma sin especificar",
});

const metadataCache = new Map();
async function listPages(path, signal, request) {
  const cached = metadataCache.get(path);
  if (request === fetch && cached?.until > Date.now()) return cached.items;
  const items = [];
  for (let page = 1; ; page++) {
    const response = await request(`${apiRoot}${path}?per_page=100&page=${page}`, {
      signal,
      credentials: "omit",
      headers: { Accept: "application/vnd.github+json" },
    });
    if (!response.ok) {
      const limited = response.status === 403 || response.status === 429;
      throw new Error(limited
        ? "GitHub ha limitado temporalmente las consultas. Puedes abrir el lanzamiento en GitHub para descargarlo."
        : "No se pudieron leer los paquetes de GitHub. Puedes reintentar o abrir el lanzamiento en GitHub.");
    }
    const batch = await response.json();
    if (!Array.isArray(batch)) throw new Error("GitHub devolvió un catálogo ilegible.");
    items.push(...batch);
    if (!response.headers.get("Link")?.includes('rel="next"')) break;
  }
  if (request === fetch) metadataCache.set(path, { items, until: Date.now() + 60_000 });
  return items;
}

export async function listReleases(signal, request = fetch) {
  const releases = await listPages("/releases", signal, request);
  return releases.filter((r) =>
    !r.draft && !r.prerelease && r.published_at && Number.isSafeInteger(r.id) &&
    (originalTag.test(r.tag_name) || collectionTag.test(r.tag_name))
  ).map((r) => ({
    id: r.id,
    tag: r.tag_name,
    title: r.name || r.tag_name,
    published: r.published_at,
    url: `${releasesUrl}/tag/${encodeURIComponent(r.tag_name)}`,
  })).sort((a, b) => b.published.localeCompare(a.published) || b.id - a.id);
}

function packageFile(release, asset) {
  const name = asset.name;
  if (asset.state !== "uploaded" || !Number.isSafeInteger(asset.size) ||
      asset.size < 1 || asset.size >= 2 ** 31 || typeof name !== "string" ||
      !name.toLowerCase().endsWith(".zip") || /[/\\\u0000-\u001f\u007f]/.test(name)) return;
  let title, platform;
  if (originalTag.test(release.tag)) {
    if (!/^LevelsOF_\d+(?:\.\d+){1,3}\.zip$/i.test(name)) return;
    title = "Colección de niveles oficiales";
    platform = "original";
  } else {
    const parts = /^(.+)--([a-z0-9-]+)\.zip$/i.exec(name);
    if (!parts) return;
    platform = parts[2].toLowerCase();
    if (platform === "original" || !Object.hasOwn(platforms, platform)) return;
    title = asset.label?.trim() || parts[1].replace(/[-_]+/g, " ");
  }
  let sha256 = /^sha256:([a-f0-9]{64})$/i.exec(asset.digest || "")?.[1].toLowerCase();
  // This upload predates GitHub's digests. Hash measured from the original 348,015,060 bytes.
  if (!sha256 && asset.id === 249283450 && asset.size === 348015060 && name === "LevelsOF_0.0.1.zip")
    sha256 = "c7d80d3f3cc6b19162acf230ad83183a99bdd9f39d2e8a5ca9ef6e2b0edd6fe8";
  if (!sha256) return;
  return { name, title, platform, size: asset.size, sha256,
    url: `${releasesUrl}/download/${encodeURIComponent(release.tag)}/${encodeURIComponent(name)}` };
}

export async function listPackages(release, signal, request = fetch) {
  const assets = await listPages(`/releases/${release.id}/assets`, signal, request);
  return assets.map((a) => packageFile(release, a)).filter(Boolean)
    .sort((a, b) => a.title.localeCompare(b.title, "es") || a.platform.localeCompare(b.platform));
}
