import { useStacValue } from "@/hooks/stac";
import { useStore } from "@/store";
import type { StacAssets, StacValue } from "@/types/stac";
import { exceedsMercatorBounds } from "@/utils/projection";
import { getSearchKey } from "@/utils/search-params";
import {
  conformsToFreeTextCollectionSearch,
  getLink,
  getSpatialExtent,
  getStacTitle,
  getThumbnailAsset,
  sanitizeBbox,
} from "@/utils/stac";
import { Badge, Heading, HStack, Stack } from "@chakra-ui/react";
import { GeoJsonLayer } from "@deck.gl/layers";
import type { AsyncDuckDBConnection } from "@duckdb/duckdb-wasm";
import bbox from "@turf/bbox";
import bboxPolygon from "@turf/bbox-polygon";
import type { Feature, FeatureCollection, GeoJsonProperties } from "geojson";
import { useEffect, useMemo } from "react";
import type { StacCollection, StacLink } from "stac-ts";
import Assets from "./assets";
import Breadcrumbs from "./breadcrumbs";
import Buttons from "./buttons";
import Children from "./children";
import { CollectionsEndpoint } from "./collections";
import Extensions from "./extensions";
import { ItemLinks } from "./items";
import Links from "./links";
import Properties from "./properties";
import Search from "./search";
import StacGeoparquet from "./stac-geoparquet";
import Description from "./ui/description";
import { WarningAlert } from "./ui/error-alert";
import Thumbnail from "./ui/thumbnail";
import Visualization from "./visualization";

export default function Value({
  href,
  value,
  connection,
}: {
  href: string;
  value: StacValue;
  connection?: AsyncDuckDBConnection;
}) {
  const lineColor = useStore((store) => store.lineColor);
  const setValueBbox = useStore((store) => store.setValueBbox);
  const setLayer = useStore((store) => store.setLayer);
  const hrefIsParquet = useStore((store) => store.hrefIsParquet);
  const setProjection = useStore((store) => store.setProjection);
  const version = value.stac_version as string;
  const thumbnailAsset = getThumbnailAsset(value);
  const description = value.description as string;
  const collectionsLink = getLink(value, "data");
  const childLinks = value.links?.filter((link) => link.rel === "child");
  const itemLinks = value.links?.filter((link) => link.rel === "item");
  const rootLink = getLink(value, "root");
  const properties = value.properties as GeoJsonProperties | undefined;
  const assets = value.assets as StacAssets | undefined;

  useEffect(() => {
    switch (value.type) {
      case "Collection":
        setValueBbox(sanitizeBbox(getSpatialExtent(value)));
        break;
      case "Feature":
        setValueBbox((value.bbox && sanitizeBbox(value.bbox)) || null);
        break;
      case "FeatureCollection": {
        const fcBbox = sanitizeBbox(bbox(value as FeatureCollection));
        setValueBbox(fcBbox);
        if (fcBbox && exceedsMercatorBounds(fcBbox)) {
          setProjection("globe");
        }
        break;
      }
    }
  }, [value, setValueBbox, hrefIsParquet, setProjection]);

  useEffect(() => {
    setLayer(
      "value",
      new GeoJsonLayer({
        id: "value",
        data: (value && toGeoJson(value)) || undefined,
        filled: true,
        getFillColor: [0, 0, 0, 0],
        getLineColor: lineColor,
        getLineWidth: 2,
        lineWidthUnits: "pixels",
      })
    );

    return () => {
      setLayer("value", undefined);
    };
  }, [value, setLayer, lineColor]);

  const typeGuessed = (value as { _typeGuessed?: boolean })._typeGuessed;

  return (
    <Stack gap={4}>
      {typeGuessed && (
        <WarningAlert
          key={href}
          title="Invalid STAC"
          description={`This object is missing a valid "type" field. stac-map guessed "${value.type}" based on its other fields, but the data are not valid STAC.`}
        />
      )}
      <Stack gap={4}>
        <Stack gap={2}>
          <Heading lineHeight={"shorter"}>
            <HStack gap={4} wrap={"wrap"}>
              {getStacTitle(value)}
              {version && <Badge variant={"surface"}>{version}</Badge>}
            </HStack>
          </Heading>
          {Array.isArray(value.stac_extensions) && (
            <Extensions extensions={value.stac_extensions as string[]} />
          )}
        </Stack>
        <Breadcrumbs value={value} />
        {thumbnailAsset && <Thumbnail asset={thumbnailAsset} />}
        {description && <Description description={description} />}
        {Array.isArray(value.keywords) && (
          <Keywords keywords={value.keywords} />
        )}
        <Buttons value={value} />
      </Stack>

      <Stack>
        {
          <Visualization
            links={value.links || []}
            assets={(value.assets as StacAssets) || ({} as StacAssets)}
          />
        }
        {collectionsLink && (
          <CollectionsEndpoint
            link={collectionsLink}
            hasCollectionSearch={conformsToFreeTextCollectionSearch(value)}
          />
        )}
        {!collectionsLink && childLinks && childLinks?.length > 0 && (
          <Children links={childLinks} />
        )}
        {itemLinks && itemLinks?.length > 0 && <ItemLinks links={itemLinks} />}
        {rootLink && <Root link={rootLink} value={value} />}
        {properties && <Properties properties={properties} />}
        {assets && <Assets assets={assets} />}
        {value.links && value.links.length > 0 && <Links links={value.links} />}
      </Stack>

      {hrefIsParquet && connection && (
        <StacGeoparquet href={href} connection={connection} />
      )}
    </Stack>
  );
}

function Root({ value, link }: { value: StacValue; link: StacLink }) {
  const result = useStacValue({ href: link.href });

  const searchLink = useMemo(() => {
    return result.data && getLink(result.data, "search");
  }, [result]);

  return searchLink && value.type === "Collection" ? (
    // Key on the catalog search link and the collection, so a change of either
    // mounts a new panel with fresh state.
    <Search
      link={searchLink}
      collection={value}
      key={getSearchKey(searchLink.href, value.id)}
    />
  ) : null;
}

function Keywords({ keywords }: { keywords: string[] }) {
  return (
    <HStack wrap={"wrap"}>
      {keywords.map((keyword) => (
        <Badge key={keyword} variant={"outline"}>
          {keyword}
        </Badge>
      ))}
    </HStack>
  );
}

function toGeoJson(value: StacValue) {
  switch (value.type) {
    case "Collection":
      return collectionToFeature(value);
    case "Feature":
      return value as Feature;
    case "FeatureCollection":
      return value as FeatureCollection;
  }
}

function collectionToFeature(collection: StacCollection) {
  const bbox = sanitizeBbox(getSpatialExtent(collection)) || [
    -180, -90, 180, 90,
  ];
  return bboxPolygon(bbox, {
    id: collection.id,
  });
}
