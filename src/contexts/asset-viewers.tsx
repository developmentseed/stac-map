import { createContext, useContext } from "react";

/**
 * How the "open in" buttons of an asset are laid out when several external
 * viewers match it:
 *
 * - `"menu"` (default): one "Open in" button with a menu of the viewers
 * - `"buttons"`: one button per viewer
 *
 * A single matching viewer is always a direct button. Set with the
 * `assetViewerLayout` prop on {@link StacMap}, or `VITE_ASSET_VIEWER_LAYOUT`
 * in the app build.
 */
export type AssetViewerLayout = "menu" | "buttons";

const AssetViewerLayoutContext = createContext<AssetViewerLayout>("menu");

export function AssetViewerLayoutProvider({
  layout,
  children,
}: {
  layout?: AssetViewerLayout;
  children: React.ReactNode;
}) {
  return (
    <AssetViewerLayoutContext.Provider value={layout ?? "menu"}>
      {children}
    </AssetViewerLayoutContext.Provider>
  );
}

export function useAssetViewerLayout(): AssetViewerLayout {
  return useContext(AssetViewerLayoutContext);
}
