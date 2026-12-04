/**
 * External viewers that can open an asset in a new tab, ported from STAC
 * Browser's asset actions (`src/actions/assets/` in radiantearth/stac-browser).
 *
 * A viewer matches an asset by its media type and/or the file extension of its
 * href, and builds a URL that passes the (absolute, http(s)) asset href to the
 * viewer. Nothing is fetched: the viewer loads the file itself, so the file
 * must be publicly readable and served with CORS headers.
 */

/** The parts of a STAC asset needed to pick viewers. */
export interface AssetLike {
  href: string;
  type?: string;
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
  /** Builds the viewer URL for an absolute http(s) asset href. */
  url: (href: string) => string;
}

/** A viewer matched to a given asset, with the URL to open. */
export interface AssetViewerLink {
  id: string;
  name: string;
  href: string;
}

const GEOJSON = ["application/geo+json"];
const PARQUET = ["application/vnd.apache.parquet", "application/x-parquet"];
const FLATGEOBUF = ["application/vnd.flatgeobuf", "application/x-flatgeobuf"];
const ARROW = ["application/vnd.apache.arrow.file"];
const CSV = ["text/csv"];
const COPC = ["application/vnd.laszip+copc"];
const PMTILES = ["application/vnd.pmtiles"];
const TILES_3D = ["application/3dtiles+json"];
const MESH = ["model/gltf-binary", "model/gltf+json", "application/fbx"];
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
  try {
    return new URL(href).pathname.split("/").pop() ?? "";
  } catch {
    return href.split(/[?#]/)[0].split("/").pop() ?? "";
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
    `const viewer = new Cesium.Viewer("cesiumContainer", {`,
    `  terrain: Cesium.Terrain.fromWorldTerrain(),`,
    `});`,
    `try {`,
    `  const tileset = await Cesium.Cesium3DTileset.fromUrl(${JSON.stringify(href)});`,
    `  viewer.scene.primitives.add(tileset);`,
    `  viewer.zoomTo(tileset);`,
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
    url: (href) => withQuery("https://geoparquet.info/", { url: href }),
  },
  {
    id: "geojson-io",
    name: "geojson.io",
    types: GEOJSON,
    extensions: ["geojson"],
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
    url: (href) => withQuery("https://kepler.gl/demo", { mapUrl: href }),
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
    url: (href) =>
      withQuery("https://source-cooperative.github.io/zarr-viewer/", {
        url: href,
      }),
  },
  {
    id: "3d-tiles-renderer",
    name: "3DTilesRendererJS",
    types: TILES_3D,
    url: (href) =>
      `https://nasa-ammos.github.io/3DTilesRendererJS/three/index.html#${href}`,
  },
  {
    id: "cesium-sandcastle",
    name: "Cesium Sandcastle",
    types: TILES_3D,
    url: cesiumSandcastleUrl,
  },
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
      withQuery(
        "https://3d.iconem.com/apps/load_potree_project_from_urlparam",
        {
          fit: "true",
          c: "elevation",
          datasetsUrls: JSON.stringify([href]),
        }
      ),
  },
  {
    // Hash `model=`; the loader is picked from the file name.
    id: "f3d",
    name: "f3d.app",
    types: MESH,
    extensions: ["glb", "gltf", "obj", "ply", "fbx", "stl"],
    url: (href) => `https://f3d.app/viewer#model=${encodeURIComponent(href)}`,
  },
  {
    id: "threepipe",
    name: "ThreePipe",
    types: MESH,
    extensions: ["glb", "gltf", "obj", "ply", "fbx", "stl", "usdz"],
    url: (href) =>
      withQuery("https://threepipe.org/examples/tweakpane-editor/", {
        model: href,
      }),
  },
  {
    // No registered media type for Gaussian splats yet. PLY is left out: most
    // PLY files are meshes or point clouds.
    id: "supersplat",
    name: "SuperSplat",
    extensions: ["splat", "ksplat", "spz", "sog"],
    url: (href) =>
      withQuery("https://superspl.at/editor", {
        load: href,
        filename: filenameOf(href),
      }),
  },
];

function matches(viewer: AssetViewer, asset: AssetLike): boolean {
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
    .map(({ id, name, url }) => ({ id, name, href: url(asset.href) }));
}
