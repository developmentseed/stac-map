/**
 * External viewers that can open an asset in a new tab, ported from STAC
 * Browser's asset actions (`src/actions/assets/` in radiantearth/stac-browser).
 *
 * A viewer matches an asset by its media type and/or the file extension of its
 * href, and builds a URL that passes the (absolute, http(s)) asset href to the
 * viewer. Nothing is fetched: the viewer loads the file itself, so the file
 * must be publicly readable and served with CORS headers.
 */

/**
 * Iconem's build of Potree's load_potree_project_from_urlparam page
 * (potree/potree#1456, not deployed on potree.org). One constant, so the host
 * can be switched.
 */
export const POTREE_LOADER_URL = "https://potree-loader.iconem.com/";

/**
 * Viewers that download the whole file into the browser before showing it
 * (`fullDownload`) are left out for assets whose `file:size` is above this
 * many bytes: kepler.gl spins forever on a multi-GB GeoParquet. Viewers that
 * read byte ranges (COG, Zarr, PMTiles, 3D Tiles, COPC, Parquet)
 * are kept whatever the size, and so is every viewer when no size is known:
 * nothing is fetched to find it out.
 */
export const MAX_FULL_DOWNLOAD_BYTES = 50 * 1024 * 1024;

/** The parts of a STAC asset needed to pick viewers. */
export interface AssetLike {
  href: string;
  type?: string;
  roles?: string[];
  /** `file:size` in bytes, if the catalog states it. */
  size?: number;
}

/** An external web viewer for one or more asset formats. */
export interface AssetViewer {
  /** Stable identifier, e.g. `pmtiles-io`. */
  id: string;
  /** Display name, e.g. `pmtiles.io`. */
  name: string;
  /** Media types (compared case-insensitively, parameters included). */
  types?: string[];
  /** Lowercase file extensions without the dot, e.g. `pmtiles`. */
  extensions?: string[];
  /** Lowercase file names, e.g. `ept.json`. */
  filenames?: string[];
  /**
   * If true, the extension (or file name) must match, and the media type, if
   * set, must be one of `types`. Use it for viewers that pick their loader
   * from the file extension.
   */
  requireExtension?: boolean;
  /** An extra match, OR-ed with the ones above (e.g. a double extension). */
  test?: (asset: AssetLike) => boolean;
  /** Loads the whole file in the browser: hidden above MAX_FULL_DOWNLOAD_BYTES. */
  fullDownload?: boolean;
  /** Builds the viewer URL for an absolute http(s) asset href. */
  url: (href: string, asset: AssetLike) => string;
}

/** A viewer matched to a given asset, with the URL to open. */
export interface AssetViewerLink {
  id: string;
  name: string;
  href: string;
  /** The viewer loads the whole file (see MAX_FULL_DOWNLOAD_BYTES). */
  fullDownload?: boolean;
}

const GEOJSON = ["application/geo+json"];
const PARQUET = ["application/vnd.apache.parquet", "application/x-parquet"];
const FLATGEOBUF = ["application/vnd.flatgeobuf", "application/x-flatgeobuf"];
const ARROW = ["application/vnd.apache.arrow.file"];
const CSV = ["text/csv"];
const KML = [
  "application/vnd.google-earth.kml+xml",
  "application/vnd.google-earth.kmz",
];
const GPX = ["application/gpx+xml"];
const COPC = ["application/vnd.laszip+copc"];
const PMTILES = ["application/vnd.pmtiles"];
const TILES_3D = ["application/3dtiles+json"];
const MESH = ["model/gltf-binary", "model/gltf+json", "application/fbx"];
/** The extension a mesh loader needs when the href has none. */
const MESH_EXTENSION: Record<string, string> = {
  "model/gltf-binary": "glb",
  "model/gltf+json": "gltf",
  "application/fbx": "fbx",
};
const COG = [
  "image/tiff; application=geotiff; profile=cloud-optimized",
  "image/vnd.stac.geotiff; cloud-optimized=true",
];
const ZARR = [
  "application/vnd.zarr",
  "application/vnd.zarr; version=2",
  "application/vnd.zarr; version=3",
  "application/vnd.zarr; version=3; profile=multiscales",
  "application/vnd+zarr",
  "application/vnd+zarr; version=2",
  "application/vnd+zarr; version=3",
  "application/x-zarr",
];

function withQuery(base: string, params: Record<string, string>): string {
  const url = new URL(base);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.append(key, value);
  }
  return url.toString();
}

function filenameOf(href: string): string {
  // a trailing slash is dropped: Zarr and Icechunk stores are folders
  try {
    return new URL(href).pathname.replace(/\/+$/, "").split("/").pop() ?? "";
  } catch {
    return href.split(/[?#]/)[0].replace(/\/+$/, "").split("/").pop() ?? "";
  }
}

function extensionOf(href: string): string {
  const name = filenameOf(href);
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

/** Base64 of a UTF-8 string (`btoa` alone only takes Latin-1). */
function base64Utf8(text: string): string {
  let binary = "";
  for (const byte of new TextEncoder().encode(text)) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

function cesiumSandcastleUrl(href: string): string {
  // Sandcastle still accepts the `code` query parameter: base64 of a JSON
  // object with `code` and `html`, see
  // https://github.com/CesiumGS/cesium/blob/main/packages/sandcastle/src/Gallery/loadFromUrl.ts
  const code = [
    // No world terrain: tilesets whose heights are not ellipsoidal sink
    // under it, and zoomTo then leaves the camera on the terrain above them.
    `const viewer = new Cesium.Viewer("cesiumContainer");`,
    `try {`,
    `  const tileset = await Cesium.Cesium3DTileset.fromUrl(${JSON.stringify(href)});`,
    `  viewer.scene.primitives.add(tileset);`,
    `  await viewer.zoomTo(tileset);`,
    `} catch (error) {`,
    `  console.log("Error loading tileset", error);`,
    `}`,
  ].join("\n");
  const html = [
    `<style>@import url(../templates/bucket.css);</style>`,
    `<div id="cesiumContainer" class="fullSize"></div>`,
  ].join("\n");
  return withQuery("https://sandcastle.cesium.com/standalone.html", {
    code: base64Utf8(JSON.stringify({ code, html })),
  });
}

/**
 * The built-in viewers, in display order. Each one was checked against the
 * viewer's source code; see the comments for the parameter it reads.
 */
export const ASSET_VIEWERS: AssetViewer[] = [
  {
    // Hash `url=` (encoded); `?url=` is only kept as a legacy redirect.
    // Also opens TileJSON (any URL whose path ends in .json).
    id: "pmtiles-io",
    name: "pmtiles.io",
    types: PMTILES,
    extensions: ["pmtiles"],
    url: (href) => `https://pmtiles.io/#url=${encodeURIComponent(href)}`,
  },
  {
    id: "geoparquet-info",
    name: "geoparquet.info",
    types: PARQUET,
    extensions: ["parquet", "geoparquet"],
    // DuckDB-Wasm over HTTP range requests (moregeo-it/geoparquet-viewer).
    url: (href) => withQuery("https://geoparquet.info/", { url: href }),
  },
  {
    // hyparquet: reads the footer, then the row groups it shows, by range
    // requests, so it is kept for large files. `iframe=true` drops its header.
    id: "parquet-table",
    name: "Parquet Table (Source Cooperative)",
    types: PARQUET,
    extensions: ["parquet", "geoparquet"],
    url: (href) =>
      withQuery("https://source-cooperative.github.io/parquet-table/", {
        iframe: "true",
        url: href,
      }),
  },
  {
    id: "geojson-io",
    name: "geojson.io",
    types: GEOJSON,
    extensions: ["geojson"],
    fullDownload: true,
    url: (href) =>
      `https://geojson.io/#data=data:text/x-url,${encodeURIComponent(href)}`,
  },
  {
    // kepler.gl picks its loader from the file extension.
    id: "kepler-gl",
    name: "kepler.gl",
    types: [...CSV, ...GEOJSON, ...PARQUET, ...ARROW, ...FLATGEOBUF],
    extensions: ["csv", "geojson", "parquet", "arrow", "fgb"],
    requireExtension: true,
    fullDownload: true,
    url: (href) => withQuery("https://kepler.gl/demo", { mapUrl: href }),
  },
  {
    // Placemark (the successor of geojson.io, by the same author) fetches
    // the whole file and picks its importer from the file extension.
    id: "placemark",
    name: "Placemark",
    types: [...GEOJSON, ...CSV, ...FLATGEOBUF, ...KML, ...GPX],
    extensions: [
      "geojson",
      "geojsonl",
      "csv",
      "tsv",
      "fgb",
      "kml",
      "kmz",
      "gpx",
      "topojson",
    ],
    requireExtension: true,
    fullDownload: true,
    url: (href) => withQuery("https://play.placemark.io/", { load: href }),
  },
  {
    id: "cog-viewer",
    name: "COG Viewer (Source Cooperative)",
    types: COG,
    url: (href) =>
      withQuery("https://source-cooperative.github.io/cog-viewer/", {
        url: href,
      }),
  },
  {
    id: "zarr-viewer",
    name: "Zarr Viewer (Source Cooperative)",
    types: ZARR,
    // Icechunk repositories have no registered media type
    extensions: ["icechunk"],
    url: (href) =>
      withQuery("https://source-cooperative.github.io/zarr-viewer/", {
        url: href,
      }),
  },
  {
    // Flies to the tileset once loaded.
    id: "cesium-sandcastle",
    name: "Cesium Sandcastle",
    types: TILES_3D,
    url: cesiumSandcastleUrl,
  },
  // Set aside: 3DTilesRendererJS's hosted example does not frame the tileset
  // (fixed camera at 400,400,400 around the recentred tileset, no URL parameter
  // for it), so most tilesets open out of view. See
  // https://github.com/NASA-AMMOS/3DTilesRendererJS/blob/master/example/three/index.js
  // {
  //   id: "3d-tiles-renderer",
  //   name: "3DTilesRendererJS",
  //   types: TILES_3D,
  //   url: (href) =>
  //     `https://nasa-ammos.github.io/3DTilesRendererJS/three/index.html#${href}`,
  // },
  {
    // viewer.copc.io redirects here. Reads `r` (comma-separated list).
    id: "eptium",
    name: "Eptium",
    types: COPC,
    filenames: ["ept.json"],
    url: (href) => withQuery("https://eptium.com/", { r: href }),
  },
  {
    id: "potree",
    name: "Potree",
    types: COPC,
    filenames: ["ept.json", "cloud.js"],
    url: (href) =>
      withQuery(POTREE_LOADER_URL, {
        fit: "true",
        c: "elevation",
        datasetsUrls: JSON.stringify([href]),
      }),
  },
  {
    // Hash `model=`; the loader is picked from the file name. No `.gltf`: it fetches the one file, so a glTF with a
    // separate `.bin` draws nothing; ThreePipe loads those.
    id: "f3d",
    name: "f3d.app",
    types: MESH.filter((t) => t !== "model/gltf+json"),
    extensions: ["glb", "obj", "ply", "fbx", "stl"],
    fullDownload: true,
    url: (href) => `https://f3d.app/viewer/#model=${encodeURIComponent(href)}`,
  },
  {
    // `model` (or `m`); `ext` names the loader when the href has no extension.
    id: "threepipe",
    name: "ThreePipe",
    types: MESH,
    extensions: [
      "glb",
      "gltf",
      "obj",
      "ply",
      "fbx",
      "stl",
      "usdz",
      "drc",
      "3dm",
      "3mf",
    ],
    fullDownload: true,
    url: (href, asset) => {
      const ext = extensionOf(href)
        ? undefined
        : MESH_EXTENSION[asset.type?.toLowerCase() ?? ""];
      return withQuery("https://threepipe.org/examples/tweakpane-editor/", {
        model: href,
        ...(ext ? { ext } : {}),
      });
    },
  },
  {
    // Every format SuperSplat imports (src/import-formats.ts in playcanvas/supersplat): PLY, SPLAT, KSPLAT, SPZ,
    // SOG, XGRIDS LCC, animated GSAF; unpacked SOG (`meta.json`) and streamed SOG (`lod-meta.json`). No media type
    // is registered for splats, so a plain `.ply` (most are meshes or point clouds), `meta.json` and
    // `lod-meta.json` (common sidecar names) only when the media type or a role says splat or Gaussian;
    // `.compressed.ply` is always a splat.
    id: "supersplat",
    name: "SuperSplat",
    extensions: ["splat", "ksplat", "spz", "sog", "lcc", "lcc2", "gsaf"],
    test: (asset) => {
      const name = filenameOf(asset.href).toLowerCase();
      if (name.endsWith(".compressed.ply")) return true;
      return (
        (name.endsWith(".ply") ||
          name === "meta.json" ||
          name === "lod-meta.json") &&
        isSplatHinted(asset)
      );
    },
    url: (href) =>
      withQuery("https://superspl.at/editor", {
        load: href,
        filename: filenameOf(href),
      }),
  },
];

function isSplatHinted(asset: AssetLike): boolean {
  return [asset.type ?? "", ...(asset.roles ?? [])].some((s) =>
    /splat|gaussian|3dgs/i.test(s)
  );
}

function tooLarge(viewer: AssetViewer, asset: AssetLike): boolean {
  return (
    !!viewer.fullDownload &&
    typeof asset.size === "number" &&
    asset.size > MAX_FULL_DOWNLOAD_BYTES
  );
}

function matches(viewer: AssetViewer, asset: AssetLike): boolean {
  if (tooLarge(viewer, asset)) return false;
  if (viewer.test?.(asset)) return true;
  const type = asset.type?.toLowerCase();
  const typeMatches =
    !!type && !!viewer.types?.some((t) => t.toLowerCase() === type);
  const name = filenameOf(asset.href).toLowerCase();
  const fileMatches =
    !!viewer.extensions?.includes(extensionOf(asset.href)) ||
    !!viewer.filenames?.includes(name);
  if (viewer.requireExtension) {
    return fileMatches && (!type || typeMatches);
  }
  return typeMatches || fileMatches;
}

/**
 * Returns the external viewers that can open an asset, with their URLs.
 * Only http(s) hrefs are considered, since the viewers run in another origin.
 */
export function getAssetViewers(
  asset: AssetLike,
  viewers: AssetViewer[] = ASSET_VIEWERS
): AssetViewerLink[] {
  if (!/^https?:\/\//i.test(asset.href)) return [];
  return viewers
    .filter((viewer) => matches(viewer, asset))
    .map(({ id, name, url, fullDownload }) => ({
      id,
      name,
      href: url(asset.href, asset),
      ...(fullDownload ? { fullDownload } : {}),
    }));
}
