/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Ian Lucas. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
  CS2BaseInventoryItem,
  CS2Economy,
  CS2EconomyItem,
  CS2InventoryItem,
  CS2ItemAppearanceOptions,
  CS2Team,
  getItemAppearance
} from "@ianlucas/cs2-lib";
import { prefersReducedMotion } from "~/reduced-motion";
import type { ViewerItem } from "~/viewer-api.client";

export const DEFAULT_VIEWER_EMBED_URL = "https://3d.cstrike.app/view";

export const VIEWER_AGENT_IDLE_CLIP =
  "ui_anims/additive_anims/t/t_idle_layer01";
// Inventory-icon poses that face the camera with empty hands; the agents' own
// icon poses are turned for the icon camera or grip a weapon that isn't drawn.
export const VIEWER_AGENT_T_POSE = "ui_anims/inventory_pose/t/cu_t_pose04";
export const VIEWER_AGENT_CT_POSE = "ui_anims/inventory_pose/ct/cu_ct_pose05";
export const VIEWER_PET_IDLE_CLIP = "chicken/world/chick_idle01";
export const VIEWER_EGG_IDLE_CLIP = "egg/chick_egg_idle_phase02";

export type ViewerItemInput =
  CS2EconomyItem | CS2InventoryItem | CS2BaseInventoryItem;

export type ViewerItemKind =
  | "weapon"
  | "melee"
  | "gloves"
  | "sticker"
  | "stickerSlab"
  | "keychain"
  | "agent"
  | "pet"
  | "petTool";

const VIEWER_RENDERABLE_KINDS: ReadonlySet<ViewerItemKind> = new Set([
  "weapon",
  "melee",
  "gloves",
  "sticker",
  "stickerSlab",
  "keychain",
  "pet"
]);

// Agents render only where their patches are previewed, not in every 3D editor,
// and the pet tools have nothing to edit.
export const VIEWER_INSPECT_KINDS: ReadonlySet<ViewerItemKind> = new Set([
  ...VIEWER_RENDERABLE_KINDS,
  "agent",
  "petTool"
]);

// The viewer's `/api/catalog` manifest: supported(id) = id <= maxId && id not
// inside a [lo, hi] hole. Carries no kind information (non-renderable kinds sit
// interleaved as "present" ids), so it only answers for ids the host already
// classified as renderable via getViewerItemKind.
export interface ViewerCatalog {
  maxId: number;
  holes: [number, number][];
}

// Loose on `holes` because the loader-serialized form (SerializeFrom) may widen
// the tuples to `number[]`.
export type ViewerCatalogLike = {
  maxId: number;
  holes: readonly (readonly number[])[];
};

/**
 * Why the server withholds the viewer, in priority order when several apply.
 */
export type ViewerServerReason =
  | "disabled"
  | "pending"
  | "catalog-failed"
  | "rate-limit-check-failed"
  | "rate-limit-check-throttled"
  | "rate-limit-exhausted";

/**
 * The server's verdict for one request, shipped through the root loader.
 * `retryAt` is when the server expects the reason to clear, when known.
 */
export type ViewerServerStatus =
  | { available: true; catalog: ViewerCatalog }
  | { available: false; reason: ViewerServerReason; retryAt?: number };

// Loose for the same reason as ViewerCatalogLike.
export type ViewerServerStatusLike =
  | { available: true; catalog: ViewerCatalogLike }
  | { available: false; reason: ViewerServerReason; retryAt?: number };

export function getViewerCatalog(
  status: ViewerServerStatusLike
): ViewerCatalogLike | undefined {
  return status.available ? status.catalog : undefined;
}

export function isViewerIdSupported(
  catalog: ViewerCatalogLike | undefined,
  id: number
): boolean {
  if (catalog === undefined || id > catalog.maxId) {
    return false;
  }
  for (const [lo, hi] of catalog.holes) {
    if (id >= lo && id <= hi) {
      return false;
    }
  }
  return true;
}

export function getViewerItemIds(item: ViewerItemInput): number[] {
  const viewerItem = toViewerItem(item);
  const ids = [viewerItem.id];
  if (viewerItem.stickers !== undefined) {
    for (const sticker of Object.values(viewerItem.stickers)) {
      if (sticker !== undefined) {
        ids.push(sticker.id);
      }
    }
  }
  if (viewerItem.keychains !== undefined) {
    for (const keychain of Object.values(viewerItem.keychains)) {
      if (keychain !== undefined) {
        ids.push(keychain.id);
      }
    }
  }
  if (viewerItem.patches !== undefined) {
    ids.push(...Object.values(viewerItem.patches));
  }
  return ids;
}

// Identifies what the viewer resolves against its catalog, so seed, wear and
// sticker placement edits don't escape a block on an unsupported composition.
export function getViewerItemKey(item: ViewerItemInput): string {
  return [...new Set(getViewerItemIds(item))]
    .sort((left, right) => left - right)
    .join(",");
}

function getEconomyItem(item: ViewerItemInput): CS2EconomyItem | undefined {
  return item instanceof CS2EconomyItem ? item : CS2Economy.items.get(item.id);
}

export function getViewerItemKind(
  item: ViewerItemInput
): ViewerItemKind | undefined {
  const economyItem = getEconomyItem(item);
  if (economyItem === undefined) {
    return undefined;
  }
  if (economyItem.isWeapon()) return "weapon";
  if (economyItem.isMelee()) return "melee";
  if (economyItem.isGloves()) return "gloves";
  if (economyItem.isStickerSlab()) return "stickerSlab";
  if (economyItem.isSticker()) return "sticker";
  if (economyItem.isKeychain()) return "keychain";
  if (economyItem.isAgent()) return "agent";
  if (economyItem.isPet()) return "pet";
  if (economyItem.isChickenEgg() || economyItem.isChickenFeed())
    return "petTool";
  return undefined;
}

export function isViewerItemSupported(
  catalog: ViewerCatalogLike | undefined,
  item: ViewerItemInput,
  kinds: ReadonlySet<ViewerItemKind> = VIEWER_RENDERABLE_KINDS
): boolean {
  const kind = getViewerItemKind(item);
  return (
    kind !== undefined &&
    kinds.has(kind) &&
    getViewerItemIds(item).every((id) => isViewerIdSupported(catalog, id))
  );
}

export function toViewerItem(
  item: ViewerItemInput,
  options?: CS2ItemAppearanceOptions
): ViewerItem {
  return item instanceof CS2EconomyItem
    ? item.getAppearance(options)
    : getItemAppearance(item, options);
}

/** The clip an agent stands in, by its team; other items keep their own pose. */
export function getViewerPose(item: ViewerItemInput): string | undefined {
  const economyItem = getEconomyItem(item);
  if (economyItem === undefined || !economyItem.isAgent()) {
    return undefined;
  }
  return economyItem.teams?.includes(CS2Team.T)
    ? VIEWER_AGENT_T_POSE
    : VIEWER_AGENT_CT_POSE;
}

export function getViewerClip(item: ViewerItemInput): string | undefined {
  const economyItem = getEconomyItem(item);
  if (economyItem === undefined || prefersReducedMotion()) {
    return undefined;
  }
  if (economyItem.isAgent()) return VIEWER_AGENT_IDLE_CLIP;
  if (economyItem.isPetEgg() || economyItem.isChickenEgg())
    return VIEWER_EGG_IDLE_CLIP;
  if (economyItem.isPet()) return VIEWER_PET_IDLE_CLIP;
  return undefined;
}

/** The item in its pose, still, as a capture shows it. */
export function toPosedViewerItem(item: ViewerItemInput): ViewerItem {
  const viewerItem = toViewerItem(item);
  const pose = getViewerPose(item);
  return pose === undefined ? viewerItem : { ...viewerItem, pose };
}

/** The item in its pose, playing its clip over it. */
export function toPlayingViewerItem(item: ViewerItemInput): ViewerItem {
  const viewerItem = toPosedViewerItem(item);
  const clip = getViewerClip(item);
  return clip === undefined ? viewerItem : { ...viewerItem, clip };
}

/**
 * The item as a viewer shows it: an icon keeps the icon's pose, a capture
 * stands in its pose without playing, and anything else plays its clip.
 */
export function toShownViewerItem(
  item: ViewerItemInput,
  mode: { icon?: boolean; capture?: boolean } = {}
): ViewerItem {
  if (mode.icon === true) return toViewerItem(item);
  if (mode.capture === true) return toPosedViewerItem(item);
  return toPlayingViewerItem(item);
}

export function buildViewerSrc(
  item?: ViewerItemInput,
  options?: {
    embedUrl?: string;
    cdn?: string;
    key?: string;
    icon?: boolean;
    capture?: boolean;
    zoom?: number;
  }
): string {
  const url = new URL(options?.embedUrl ?? DEFAULT_VIEWER_EMBED_URL);
  if (item !== undefined) {
    url.searchParams.set(
      "item",
      JSON.stringify(toShownViewerItem(item, options))
    );
  }
  if (options?.key !== undefined) {
    url.searchParams.set("key", options.key);
  }
  if (options?.cdn !== undefined) {
    url.searchParams.set("cdn", options.cdn);
  }
  if (options?.icon === true) {
    url.searchParams.set("icon", "");
  }
  if (options?.capture === true) {
    url.searchParams.set("capture", "");
  }
  if (options?.zoom !== undefined) {
    url.searchParams.set("zoom", String(options.zoom));
  }
  return url.toString();
}
