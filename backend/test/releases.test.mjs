import test from 'node:test';
import assert from 'node:assert/strict';
import { listReleases, listPackages } from '../../community-releases.js';

function pages(batches, path) {
  let next = 1;
  return async (url, init) => {
    assert.equal(url, `https://api.github.com/repos/hadqueddani/yarm${path}?per_page=100&page=${next}`);
    assert.equal(init.credentials, 'omit');
    const batch = batches[next - 1];
    next++;
    assert.ok(batch, 'page exists');
    return Response.json(batch, { headers: next <= batches.length ? { Link: '<next>; rel="next"' } : {} });
  };
}

const release = { id: 42, tag: 'niveles-bite-v1' };
const makeAsset = (name, extra = {}) => ({
  name, state: 'uploaded', size: 500_000_000, digest: 'sha256:' + 'a'.repeat(64), ...extra,
});

test('official releases span pages, hide previews and appear newest first', async () => {
  const releaseRow = (id, tag, fields = {}) => ({
    id, tag_name: tag, published_at: '2026-01-01T00:00:00Z', ...fields,
  });
  const batches = [
    [releaseRow(1, 'Levels_OF'), releaseRow(3, 'game-v2'), releaseRow(4, 'niveles-draft', { draft: true })],
    [releaseRow(2, 'niveles-canción', { published_at: '2026-12-01T00:00:00Z' }),
      releaseRow(5, 'niveles-beta', { prerelease: true })],
  ];
  const result = await listReleases(undefined, pages(batches, '/releases'));
  assert.deepEqual(result.map((r) => r.tag), ['niveles-canción', 'Levels_OF']);
});

test('all 1,000 platform packages are available including the final page', async () => {
  const batches = Array.from({ length: 10 }, (_, page) =>
    Array.from({ length: 100 }, (_, i) => makeAsset(`Nivel-${page * 100 + i}--android.zip`)));
  const files = await listPackages(release, undefined, pages(batches, '/releases/42/assets'));
  assert.equal(files.length, 1000);
  assert.equal(files.find((f) => f.name === 'Nivel-999--android.zip').size, 500_000_000);
});

test('download links target the official release and require a complete platform ZIP and SHA-256', async () => {
  const batches = [[
    makeAsset('Mi-Nivel--windows-x64.zip', { label: 'Mi nivel', browser_download_url: 'https://example.org/' }),
    makeAsset('Mi-Nivel--android.zip'), makeAsset('Mi-Nivel--portable.zip'),
    makeAsset('Mi-Nivel--android.zip', { state: 'starter' }), makeAsset('SinFirma--android.zip', { digest: null }),
    makeAsset('Demasiado--android.zip', { size: 2 ** 31 }), makeAsset('Juego.zip'),
    makeAsset('SinDestino--otro.zip'), makeAsset('archivo.txt'),
  ]];
  const files = await listPackages(release, undefined, pages(batches, '/releases/42/assets'));
  assert.deepEqual(files.map((a) => a.platform).sort(), ['android', 'portable', 'windows-x64']);
  const windows = files.find((a) => a.platform === 'windows-x64');
  assert.equal(windows.title, 'Mi nivel');
  assert.equal(windows.url, 'https://github.com/hadqueddani/yarm/releases/download/niveles-bite-v1/Mi-Nivel--windows-x64.zip');
  assert.equal(windows.sha256, 'a'.repeat(64));
});

test('legacy 0.0.1 has its measured hash without inferring a platform', async () => {
  const legacy = { id: 17, tag: 'Levels_OF' };
  const file = makeAsset('LevelsOF_0.0.1.zip', { id: 249283450, size: 348015060, digest: null });
  const files = await listPackages(legacy, undefined, pages([[file, { ...file, id: 999 }]], '/releases/17/assets'));
  assert.equal(files.length, 1);
  assert.equal(files[0].platform, 'original');
  assert.equal(files[0].sha256, 'c7d80d3f3cc6b19162acf230ad83183a99bdd9f39d2e8a5ca9ef6e2b0edd6fe8');
});

test('GitHub request limits produce a recoverable catalog error', async () => {
  await assert.rejects(listReleases(undefined, async () => new Response(null, { status: 429 })), /GitHub/);
});
