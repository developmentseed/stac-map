import { useAssetViewerLayout } from "@/contexts/asset-viewers";
import type { StacAssets } from "@/types/stac";
import { getAssetViewers, type AssetViewerLink } from "@/utils/asset-actions";
import { getBandCount } from "@/utils/stac";
import {
  Badge,
  Button,
  ButtonGroup,
  Card,
  Clipboard,
  HStack,
  IconButton,
  Menu,
  Portal,
  Stack,
} from "@chakra-ui/react";
import {
  LuChevronDown,
  LuDownload,
  LuExternalLink,
  LuFileArchive,
} from "react-icons/lu";
import type { StacAsset } from "stac-ts";
import Section from "./ui/section";

export default function Assets({ assets }: { assets: StacAssets }) {
  return (
    <Section icon={<LuFileArchive />} title="Assets">
      <Stack>
        {Object.entries(assets).map(([key, asset]) => (
          <AssetCard key={key} assetKey={key} asset={asset} />
        ))}
      </Stack>
    </Section>
  );
}

function AssetCard({
  assetKey,
  asset,
}: {
  assetKey: string;
  asset: StacAsset;
}) {
  const scheme = asset.href.split(":").at(0);
  const bandCount = getBandCount(asset);
  const alternate = (
    asset as {
      alternate?: Record<string, { href: string; title?: string }>;
    }
  ).alternate;

  return (
    <Card.Root size={"sm"} variant={"outline"}>
      <Card.Body gap={4}>
        <Card.Title>
          {asset.title || assetKey}
          {bandCount !== undefined && (
            <Card.Description as={"span"} ms={2}>
              {bandCount} band{bandCount === 1 ? "" : "s"}
            </Card.Description>
          )}
        </Card.Title>
        <Card.Description>
          {Array.isArray(asset.roles) &&
            asset.roles.map((role) => <Badge key={role}>{role}</Badge>)}
          {asset.type && <Badge>{asset.type}</Badge>}
        </Card.Description>
        <Card.Footer>
          <HStack wrap={"wrap"} gap={2}>
            <HrefButtons
              label={scheme ?? "href"}
              href={asset.href}
              asset={asset}
            />
            {alternate &&
              Object.entries(alternate).map(([altKey, alt]) => (
                <HrefButtons
                  key={altKey}
                  label={altKey}
                  href={alt.href}
                  asset={asset}
                />
              ))}
          </HStack>
        </Card.Footer>
      </Card.Body>
    </Card.Root>
  );
}

function HrefButtons({
  label,
  href,
  asset,
}: {
  label: string;
  href: string;
  asset?: StacAsset;
}) {
  const layout = useAssetViewerLayout();
  const isHttp = /^https?:/i.test(href);
  // the media type, roles and `file:size` are the asset's, for its alternate
  // hrefs too
  const size = asset?.["file:size"];
  const viewers = isHttp
    ? getAssetViewers({
        href,
        type: asset?.type,
        roles: asset?.roles,
        size: typeof size === "number" ? size : undefined,
      })
    : [];
  return (
    <HStack gap={2} wrap={"wrap"}>
      <ButtonGroup size={"2xs"} variant={"surface"} attached>
        <Clipboard.Root value={href}>
          <Clipboard.Trigger asChild>
            <Button>
              <Clipboard.Indicator />
              &nbsp;{label}
            </Button>
          </Clipboard.Trigger>
        </Clipboard.Root>
        {isHttp && (
          <IconButton asChild aria-label={`Download ${label}`}>
            <a href={href} download target={"_blank"} rel={"noreferrer"}>
              <LuDownload />
            </a>
          </IconButton>
        )}
      </ButtonGroup>
      {viewers.length > 0 && (
        <ButtonGroup size={"2xs"} variant={"surface"}>
          {viewers.length > 1 && layout === "menu" ? (
            <ViewersMenu label={label} viewers={viewers} />
          ) : (
            viewers.map((viewer) => (
              <ViewerButton key={viewer.id} viewer={viewer} />
            ))
          )}
        </ButtonGroup>
      )}
    </HStack>
  );
}

/** A single external viewer, opened directly. */
function ViewerButton({ viewer }: { viewer: AssetViewerLink }) {
  return (
    <Button asChild title={`Open in ${viewer.name}`}>
      <a href={viewer.href} target={"_blank"} rel={"noopener noreferrer"}>
        <LuExternalLink />
        {viewer.name}
      </a>
    </Button>
  );
}

/** Several external viewers match: list them in a menu. */
function ViewersMenu({
  label,
  viewers,
}: {
  label: string;
  viewers: AssetViewerLink[];
}) {
  return (
    <Menu.Root>
      <Menu.Trigger asChild>
        <Button aria-label={`Open ${label} in an external viewer`}>
          <LuExternalLink />
          Open in
          <LuChevronDown />
        </Button>
      </Menu.Trigger>
      <Portal>
        <Menu.Positioner>
          <Menu.Content>
            {viewers.map((viewer) => (
              <Menu.Item key={viewer.id} value={viewer.id} asChild>
                <a
                  href={viewer.href}
                  target={"_blank"}
                  rel={"noopener noreferrer"}
                >
                  {viewer.name}
                </a>
              </Menu.Item>
            ))}
          </Menu.Content>
        </Menu.Positioner>
      </Portal>
    </Menu.Root>
  );
}
