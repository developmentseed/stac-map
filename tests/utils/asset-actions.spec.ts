import { describe, expect, it } from "vitest";
import {
  ASSET_VIEWERS,
  MAX_FULL_DOWNLOAD_BYTES,
  getAssetViewers,
} from "../../src/utils/asset-actions";

function ids(href: string, type?: string) {
  return getAssetViewers({ href, type }).map((viewer) => viewer.id);
}

function urlOf(id: string, href: string, type?: string) {
  return getAssetViewers({ href, type }).find((viewer) => viewer.id === id)
    ?.href;
}

describe("getAssetViewers", () => {
  it("ignores non-http hrefs", () => {
    expect(ids("s3://bucket/file.pmtiles")).toEqual([]);
    expect(ids("./relative.geojson", "application/geo+json")).toEqual([]);
  });

  it("returns nothing for formats without a viewer", () => {
    expect(ids("https://example.com/thumb.png", "image/png")).toEqual([]);
  });

  it("matches PMTiles by media type or extension", () => {
    expect(ids("https://example.com/tiles", "application/vnd.pmtiles")).toEqual(
      ["pmtiles-io"]
    );
    expect(ids("https://example.com/tiles.pmtiles")).toEqual(["pmtiles-io"]);
    expect(urlOf("pmtiles-io", "https://example.com/a b.pmtiles")).toBe(
      "https://pmtiles.io/#url=https%3A%2F%2Fexample.com%2Fa%20b.pmtiles"
    );
  });

  it("compares media types case-insensitively", () => {
    expect(
      ids(
        "https://example.com/x.tif",
        "image/tiff; application=geotiff; profile=Cloud-Optimized"
      )
    ).toEqual(["cog-viewer"]);
  });

  it("offers geojson.io, kepler.gl and Placemark for GeoJSON", () => {
    expect(
      ids("https://example.com/data.geojson", "application/geo+json")
    ).toEqual(["geojson-io", "kepler-gl", "placemark"]);
    expect(urlOf("geojson-io", "https://example.com/data.geojson")).toBe(
      "https://geojson.io/#data=data:text/x-url,https%3A%2F%2Fexample.com%2Fdata.geojson"
    );
  });

  it("only offers kepler.gl when the extension tells it the format", () => {
    // kepler.gl picks its loader from the file extension
    expect(ids("https://example.com/data", "application/geo+json")).toEqual([
      "geojson-io",
    ]);
    // a known extension with an unrelated media type is not enough
    expect(ids("https://example.com/data.csv", "application/json")).toEqual([]);
    expect(ids("https://example.com/data.fgb")).toEqual([
      "kepler-gl",
      "placemark",
    ]);
    expect(urlOf("kepler-gl", "https://example.com/data.csv", "text/csv")).toBe(
      "https://kepler.gl/demo?mapUrl=https%3A%2F%2Fexample.com%2Fdata.csv"
    );
  });

  it("offers Placemark for KML, GPX and TopoJSON, by extension", () => {
    expect(ids("https://example.com/a.kml")).toEqual(["placemark"]);
    expect(ids("https://example.com/a.kmz")).toEqual(["placemark"]);
    expect(ids("https://example.com/a.gpx", "application/gpx+xml")).toEqual([
      "placemark",
    ]);
    expect(ids("https://example.com/a.topojson")).toEqual(["placemark"]);
    expect(urlOf("placemark", "https://example.com/a.kml")).toBe(
      "https://play.placemark.io/?load=https%3A%2F%2Fexample.com%2Fa.kml"
    );
  });

  it("ignores the query string when reading the extension", () => {
    expect(ids("https://example.com/a.parquet?sig=abc")).toEqual([
      "geoparquet-info",
      "parquet-table",
      "kepler-gl",
    ]);
  });

  it("hides the full-download viewers above MAX_FULL_DOWNLOAD_BYTES", () => {
    const href = "https://example.com/big.parquet";
    const type = "application/vnd.apache.parquet";
    const at = (size?: number) =>
      getAssetViewers({ href, type, size }).map((viewer) => viewer.id);
    expect(at()).toEqual(["geoparquet-info", "parquet-table", "kepler-gl"]);
    expect(at(MAX_FULL_DOWNLOAD_BYTES)).toContain("kepler-gl");
    expect(at(MAX_FULL_DOWNLOAD_BYTES + 1)).toEqual([
      "geoparquet-info",
      "parquet-table",
    ]);
    const glb = (size?: number) =>
      getAssetViewers({ href: "https://example.com/m.glb", size }).map(
        (viewer) => viewer.id
      );
    expect(glb(1e9)).toEqual([]);
    // the links say which viewers download the whole file
    expect(
      getAssetViewers({ href, type })
        .filter((viewer) => viewer.fullDownload)
        .map((viewer) => viewer.id)
    ).toEqual(["kepler-gl"]);
  });

  it("passes parquet-table its iframe mode", () => {
    expect(urlOf("parquet-table", "https://example.com/a.parquet")).toBe(
      "https://source-cooperative.github.io/parquet-table/?iframe=true&url=https%3A%2F%2Fexample.com%2Fa.parquet"
    );
  });

  it("offers the 3D Tiles viewers", () => {
    const href = "https://example.com/tileset.json";
    expect(ids(href, "application/3dtiles+json")).toEqual([
      "cesium-sandcastle",
      "3d-tiles-renderer",
    ]);
    expect(urlOf("3d-tiles-renderer", href, "application/3dtiles+json")).toBe(
      "https://nasa-ammos.github.io/3DTilesRendererJS/three/index.html#https://example.com/tileset.json"
    );
    const sandcastle = urlOf(
      "cesium-sandcastle",
      href,
      "application/3dtiles+json"
    )!;
    const payload = JSON.parse(
      atob(new URL(sandcastle).searchParams.get("code")!)
    );
    expect(payload.code).toContain(`fromUrl("${href}")`);
    expect(payload.html).toContain("cesiumContainer");
  });

  it("encodes non Latin-1 characters in the Sandcastle payload", () => {
    const href = "https://example.com/été/tileset.json";
    const sandcastle = urlOf(
      "cesium-sandcastle",
      href,
      "application/3dtiles+json"
    )!;
    const binary = atob(new URL(sandcastle).searchParams.get("code")!);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const payload = JSON.parse(new TextDecoder().decode(bytes));
    expect(payload.code).toContain(href);
  });

  it("offers point cloud viewers for COPC and EPT", () => {
    expect(
      ids("https://example.com/pc.copc.laz", "application/vnd.laszip+copc")
    ).toEqual(["eptium", "potree"]);
    expect(ids("https://example.com/ept/ept.json")).toEqual([
      "eptium",
      "potree",
    ]);
    expect(
      urlOf(
        "eptium",
        "https://example.com/pc.laz",
        "application/vnd.laszip+copc"
      )
    ).toBe("https://eptium.com/?r=https%3A%2F%2Fexample.com%2Fpc.laz");
  });

  it("offers mesh viewers and keeps PLY out of the splat viewer", () => {
    expect(ids("https://example.com/model.glb")).toEqual(["f3d", "threepipe"]);
    expect(ids("https://example.com/model.ply")).toEqual(["f3d", "threepipe"]);
    expect(ids("https://example.com/model.3mf")).toEqual(["threepipe"]);
    expect(ids("https://example.com/scene.compressed.ply")).toEqual([
      "f3d",
      "threepipe",
      "supersplat",
    ]);
    expect(urlOf("f3d", "https://example.com/model.glb")).toBe(
      "https://f3d.app/viewer/#model=https%3A%2F%2Fexample.com%2Fmodel.glb"
    );
    expect(ids("https://example.com/model.gltf")).toEqual(["threepipe"]);
  });

  it("passes the file name to SuperSplat", () => {
    const url = new URL(
      urlOf("supersplat", "https://example.com/s/scene.spz?token=1")!
    );
    expect(url.origin + url.pathname).toBe("https://superspl.at/editor");
    expect(url.searchParams.get("load")).toBe(
      "https://example.com/s/scene.spz?token=1"
    );
    expect(url.searchParams.get("filename")).toBe("scene.spz");
  });

  it("tells ThreePipe the format when the href has no extension", () => {
    const url = new URL(
      urlOf("threepipe", "https://example.com/blob/123", "model/gltf-binary")!
    );
    expect(url.searchParams.get("ext")).toBe("glb");
    expect(
      new URL(
        urlOf("threepipe", "https://example.com/m.glb")!
      ).searchParams.has("ext")
    ).toBe(false);
  });

  it("opens meta.json in SuperSplat only when it is said to be a splat", () => {
    expect(ids("https://example.com/s/meta.json", "application/json")).toEqual(
      []
    );
    expect(
      getAssetViewers({
        href: "https://example.com/s/meta.json",
        type: "application/json",
        roles: ["data", "gaussian-splat"],
      }).map((viewer) => viewer.id)
    ).toEqual(["supersplat"]);
    expect(
      ids("https://example.com/s/lod-meta.json", "application/vnd.splat")
    ).toEqual(["supersplat"]);
  });

  it("opens every SuperSplat format", () => {
    for (const ext of [
      "splat",
      "ksplat",
      "spz",
      "sog",
      "lcc",
      "lcc2",
      "gsaf",
    ]) {
      expect(ids(`https://example.com/s/scene.${ext}`)).toContain("supersplat");
    }
    // a plain PLY only when it is said to be a splat
    expect(ids("https://example.com/s/scene.ply")).not.toContain("supersplat");
    expect(
      getAssetViewers({
        href: "https://example.com/s/scene.ply",
        roles: ["data", "3dgs"],
      }).map((viewer) => viewer.id)
    ).toContain("supersplat");
  });

  it("offers the Zarr viewer for Zarr media types and Icechunk stores", () => {
    expect(
      ids("https://example.com/store.zarr", "application/vnd.zarr; version=3")
    ).toEqual(["zarr-viewer"]);
    expect(ids("https://example.com/repo.icechunk/")).toEqual(["zarr-viewer"]);
  });

  it("accepts a custom list of viewers", () => {
    const custom = ASSET_VIEWERS.filter((viewer) => viewer.id === "f3d");
    expect(
      getAssetViewers({ href: "https://example.com/model.glb" }, custom).map(
        (viewer) => viewer.id
      )
    ).toEqual(["f3d"]);
  });

  it("has unique viewer ids", () => {
    const all = ASSET_VIEWERS.map((viewer) => viewer.id);
    expect(new Set(all).size).toBe(all.length);
  });
});
