import { main, esc, bytes, date, options, head, state, btn, loading, failure, title } from "./community-ui.js";
import { releasesUrl, platforms, listReleases, listPackages } from "./community-releases.js";

export const officialPublishLink = '<a class="text-link" href="#/oficiales/publicar">Publicar un paquete oficial con bundles</a>';

export function officialPublisher() {
  title("Publicar un paquete oficial");
  main.innerHTML = head("Creadores", "Publicar un paquete oficial",
    "Publica desde una cuenta con permiso de escritura en el repositorio de YARM. Cada ZIP debe pesar menos de 2 GiB.") +
    `<div class="form-shell panel stack"><ol class="official-instructions">
      <li>Prepara un ZIP del nivel por plataforma. Añade la plataforma antes de la extensión, por ejemplo <code>Bite--windows-x64.zip</code> o <code>Bite--android.zip</code>.</li>
      <li>En GitHub, crea un lanzamiento con una etiqueta que empiece por <code>niveles-</code>, como <code>niveles-bite-v1</code>. El título del lanzamiento aparecerá en el portal.</li>
      <li>Adjunta los ZIP y publica la versión final. El catálogo leerá de GitHub los archivos, su tamaño y su SHA-256.</li>
    </ol><details><summary>Plataformas admitidas</summary>
      <p class="hint">Usa <code>windows-x64</code>, <code>android</code>, <code>linux-x64</code> o <code>macos</code> según el destino de exportación de Unity. Usa <code>portable</code> para niveles de datos compatibles con todas las plataformas.</p>
    </details><div class="controls">${btn(releasesUrl + "/new", "Crear lanzamiento en GitHub", "lime")}${btn("#/oficiales", "Ver descargas oficiales")}</div></div>`;
}

function fileCard(file) {
  return `<article class="official-file"><div><h2>${esc(file.title)}</h2>
    <p class="by">${esc(platforms[file.platform])}</p></div>
    <a class="btn lime" href="${esc(file.url)}" aria-label="${esc(`Descargar ${file.title} · ${platforms[file.platform]} · ${bytes(file.size)}`)}">Descargar ZIP · ${bytes(file.size)}</a>
    <details><summary>Archivo y SHA-256</summary><p>${esc(file.name)}</p><code>${esc(file.sha256)}</code></details></article>`;
}

function showFiles(target, files) {
  if (!files.length) {
    target.innerHTML = state("Este lanzamiento aún no tiene paquetes disponibles",
      "Los ZIP publicados aparecen cuando tienen una plataforma reconocida y una huella de integridad.");
    return;
  }
  if (files.length === 1) {
    target.innerHTML = fileCard(files[0]);
    return;
  }
  target.innerHTML = `<form class="filters" role="search">
    <label>Buscar paquete<input type="search" name="q" placeholder="Nombre del nivel o paquete"></label>
    <label>Plataforma<select name="platform">${options({ "": "Todas", ...platforms }, "")}</select></label>
    </form><div class="official-results" aria-live="polite"></div><div class="more"></div>`;
  const form = target.querySelector("form");
  const output = target.querySelector(".official-results");
  const more = target.querySelector(".more");
  let limit = 24;
  function draw() {
    const search = form.elements.q.value.trim().toLocaleLowerCase("es");
    const platform = form.elements.platform.value;
    const matches = files.filter((file) =>
      (!platform || file.platform === platform ||
        (file.platform === "portable" && platform !== "original")) &&
      (file.title + " " + file.name).toLocaleLowerCase("es").includes(search));
    output.innerHTML = matches.length
      ? matches.slice(0, limit).map(fileCard).join("")
      : state("Sin paquetes para este filtro", "Prueba otra plataforma o borra el texto de búsqueda.");
    more.replaceChildren();
    if (matches.length > limit) {
      const button = document.createElement("button");
      button.className = "btn outline";
      button.textContent = "Mostrar más paquetes";
      button.onclick = () => { limit += 24; draw(); };
      more.append(button);
    }
  }
  form.onsubmit = (event) => event.preventDefault();
  form.oninput = () => { limit = 24; draw(); };
  draw();
}

export async function officialCatalog(query, signal) {
  title("Descargas oficiales");
  main.innerHTML = head("YARM", "Descargas oficiales",
    "Descarga los paquetes de niveles de YARM desde GitHub.") +
    `<div class="page-body"><div id="official-catalog"></div>
    <div class="official-links"><a class="text-link" href="${releasesUrl}">Ver lanzamientos en GitHub</a>${officialPublishLink}</div></div>`;
  const catalog = document.getElementById("official-catalog");
  const load = async () => {
    loading(catalog);
    try {
      const releases = await listReleases(signal);
      if (signal.aborted) return;
      if (!releases.length) {
        catalog.innerHTML = state("Todavía no hay lanzamientos oficiales", "Los paquetes publicados por YARM aparecerán aquí.");
        return;
      }
      const tag = query.get("version");
      const release = tag ? releases.find((item) => item.tag === tag) : releases[0];
      if (!release) {
        catalog.innerHTML = state("Lanzamiento no disponible", "Selecciona una de las versiones publicadas.",
          btn("#/oficiales", "Ver lanzamientos"));
        return;
      }
      catalog.innerHTML = `<div class="version-block"><label>Lanzamiento<select id="official-version">
        ${releases.map((r) => `<option value="${esc(r.tag)}"${r.tag === release.tag ? " selected" : ""}>${esc(r.title)}</option>`).join("")}
        </select></label><div><span class="hint">Publicado el ${esc(date(release.published))} UTC</span><br>
        <a class="text-link" href="${esc(release.url)}">Notas del lanzamiento</a></div></div><div id="official-files"></div>`;
      catalog.querySelector("select").onchange = (event) => {
        location.hash = "#/oficiales?version=" + encodeURIComponent(event.target.value);
      };
      const target = catalog.querySelector("#official-files");
      const loadFiles = async () => {
        loading(target);
        try {
          const files = await listPackages(release, signal);
          if (!signal.aborted) showFiles(target, files);
        } catch (error) {
          failure(target, error, loadFiles);
        }
      };
      await loadFiles();
    } catch (error) {
      failure(catalog, error, load);
    }
  };
  await load();
}
