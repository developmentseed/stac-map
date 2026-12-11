import {
  Box,
  ChakraProvider,
  defaultSystem,
  type SystemContext,
} from "@chakra-ui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useMemo, type ReactNode } from "react";
import {
  MapProvider,
  type LayerProps,
  type SourceProps,
} from "react-map-gl/maplibre";
import { AuthProvider, type AuthProviderProps } from "react-oidc-context";
import type { Example } from "../constants";
import {
  AssetViewerLayoutProvider,
  type AssetViewerLayout,
} from "../contexts/asset-viewers";
import { AuthEnabledProvider } from "../contexts/auth-enabled";
import { ExamplesProvider } from "../contexts/examples";
import { StacBrowserUrlProvider } from "../contexts/stac-browser";
import App from "./app";
import ErrorListener from "./error-listener";
import { OidcTokenSync } from "./oidc-token-sync";
import { LoginSplash } from "./ui/auth";
import {
  ColorModeProvider,
  type ColorModeProviderProps,
} from "./ui/color-mode";
import { Toaster } from "./ui/toaster";
import UrlBootstrap from "./url-bootstrap";

export interface ExtraLayerProps {
  source: SourceProps;
  layer: LayerProps;
}

export interface StacMapProps {
  /** Initial STAC URL to load on mount when no `?href=` is present in the URL. */
  defaultHref?: string;
  /** Override the Chakra UI system. Defaults to `defaultSystem`. */
  chakraSystem?: SystemContext;
  /** Forwarded to the internal next-themes ColorModeProvider. */
  colorMode?: Omit<ColorModeProviderProps, "children">;
  /** Reuse a host-app QueryClient instead of the internal one. */
  queryClient?: QueryClient;
  /** Wrap the inner tree in `react-oidc-context` AuthProvider with these settings. */
  auth?: AuthProviderProps;
  /** Override the STAC Browser external link prefix. */
  stacBrowserUrl?: string;
  /**
   * How several matching external viewers are shown on an asset: one "Open
   * in" menu (`"menu"`, the default) or one button per viewer (`"buttons"`).
   */
  assetViewerLayout?: AssetViewerLayout;
  /** Optional footer rendered below the map (e.g. version + changelog). */
  footer?: ReactNode;
  /** Source and layer information for extra maplibre layers */
  extraLayers?: ExtraLayerProps[];
  /**
   * Override the list of example STAC resources shown in the Examples menu.
   * Pass an empty array to hide the Examples button entirely. Defaults to a
   * built-in list of public STAC catalogs and APIs.
   */
  examples?: Example[];
  /**
   * Skip the internal `ChakraProvider` and `ColorModeProvider`. Use when the
   * host app already mounts its own Chakra v3 system and `next-themes`
   * provider; the `chakraSystem` and `colorMode` props are ignored when true.
   */
  disableChakraProvider?: boolean;
}

let mountCount = 0;

/**
 * Single-component entry point for stac-map. Mount at most one instance per
 * page; the underlying Zustand store, DuckDB connection, and maplibre-gl are
 * singletons.
 */
export function StacMap({
  defaultHref,
  chakraSystem,
  colorMode,
  queryClient: externalQueryClient,
  auth,
  stacBrowserUrl,
  assetViewerLayout,
  footer,
  extraLayers,
  examples,
  disableChakraProvider = false,
}: StacMapProps) {
  useEffect(() => {
    mountCount += 1;
    if (mountCount > 1) {
      console.error(
        "<StacMap> was mounted more than once on the same page. Its store, DuckDB connection, and maplibre-gl are singletons; expect inconsistent state."
      );
    }
    return () => {
      mountCount -= 1;
    };
  }, []);

  const queryClient = useMemo(
    () =>
      externalQueryClient ??
      new QueryClient({
        defaultOptions: { queries: { staleTime: Infinity, retry: 1 } },
      }),
    [externalQueryClient]
  );

  const inner = (
    <QueryClientProvider client={queryClient}>
      <AuthEnabledProvider enabled={!!auth}>
        <StacBrowserUrlProvider url={stacBrowserUrl}>
          <AssetViewerLayoutProvider layout={assetViewerLayout}>
            <ExamplesProvider examples={examples}>
              <MapProvider>
                <UrlBootstrap defaultHref={defaultHref} />
                <App footer={footer} extraLayers={extraLayers} />
              </MapProvider>
            </ExamplesProvider>
          </AssetViewerLayoutProvider>
        </StacBrowserUrlProvider>
      </AuthEnabledProvider>
    </QueryClientProvider>
  );

  const wrapped = (
    <Box position="relative" h="100%" w="100%" overflow="hidden">
      <ErrorListener />
      <Toaster />
      {auth ? (
        <AuthProvider {...auth}>
          <OidcTokenSync />
          <LoginSplash>{inner}</LoginSplash>
        </AuthProvider>
      ) : (
        inner
      )}
    </Box>
  );

  if (disableChakraProvider) {
    return wrapped;
  }

  return (
    <ChakraProvider value={chakraSystem ?? defaultSystem}>
      <ColorModeProvider {...colorMode}>{wrapped}</ColorModeProvider>
    </ChakraProvider>
  );
}

export default StacMap;
