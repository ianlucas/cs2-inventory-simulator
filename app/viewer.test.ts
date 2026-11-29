/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Ian Lucas. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
  CS2_CHICKEN_EGG_TOOL_DEFINITION_INDEX,
  CS2_CHICKEN_FEED_TOOL_DEFINITION_INDEX,
  CS2_ITEMS,
  CS2_NAMETAG_TOOL_DEFINITION_INDEX,
  CS2_PET_EGG_VARIANT_INDEX,
  CS2Economy,
  CS2ItemType,
  CS2RarityColor,
  CS2ItemTeam,
  ensure
} from "@ianlucas/cs2-lib";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildViewerSrc,
  DEFAULT_VIEWER_EMBED_URL,
  getViewerClip,
  getViewerItemIds,
  getViewerPose,
  isViewerIdSupported,
  isViewerItemSupported,
  toViewerItem,
  VIEWER_AGENT_CT_POSE,
  VIEWER_AGENT_IDLE_CLIP,
  VIEWER_AGENT_T_POSE,
  VIEWER_EGG_IDLE_CLIP,
  VIEWER_INSPECT_KINDS,
  VIEWER_PET_IDLE_CLIP
} from "./viewer";

const catalog = {
  maxId: 100,
  holes: [
    [10, 12],
    [20, 20]
  ] as [number, number][]
};

const gloves = ensure(
  CS2_ITEMS.filter((item) => item.type === CS2ItemType.Gloves)
);
const gloveFamilyBase = ensure(
  gloves.find((item) => item.isBase === true && item.isDefault !== true)
);
const gloveTeamDefault = ensure(gloves.find((item) => item.isDefault === true));
const paintedGlove = ensure(gloves.find((item) => item.isBase !== true));
const gloveCatalog = {
  maxId: 30_000,
  holes: [] as [number, number][]
};

CS2Economy.load({
  items: [
    gloveFamilyBase,
    gloveTeamDefault,
    paintedGlove,
    { id: 5, type: CS2ItemType.Weapon, rarityColor: CS2RarityColor.Common },
    { id: 11, type: CS2ItemType.Weapon, rarityColor: CS2RarityColor.Common },
    { id: 50, type: CS2ItemType.Sticker, rarityColor: CS2RarityColor.Common },
    { id: 60, type: CS2ItemType.MusicKit, rarityColor: CS2RarityColor.Common },
    {
      id: 61,
      type: CS2ItemType.Collectible,
      rarityColor: CS2RarityColor.Common
    },
    { id: 63, type: CS2ItemType.Melee, rarityColor: CS2RarityColor.Common },
    { id: 64, type: CS2ItemType.Sticker, rarityColor: CS2RarityColor.Common },
    { id: 200, type: CS2ItemType.Sticker, rarityColor: CS2RarityColor.Common },
    {
      id: 80,
      type: CS2ItemType.Agent,
      rarityColor: CS2RarityColor.Common,
      team: CS2ItemTeam.T
    },
    {
      id: 82,
      type: CS2ItemType.Agent,
      rarityColor: CS2RarityColor.Common,
      team: CS2ItemTeam.CT
    },
    { id: 81, type: CS2ItemType.Patch, rarityColor: CS2RarityColor.Common },
    { id: 12, type: CS2ItemType.Patch, rarityColor: CS2RarityColor.Common },
    {
      id: 90,
      type: CS2ItemType.Pet,
      rarityColor: CS2RarityColor.Rare,
      variantIndex: 3,
      styleCount: 13
    },
    {
      id: 91,
      type: CS2ItemType.Tool,
      rarityColor: CS2RarityColor.Common,
      definitionIndex: CS2_CHICKEN_EGG_TOOL_DEFINITION_INDEX
    },
    {
      id: 92,
      type: CS2ItemType.Tool,
      rarityColor: CS2RarityColor.Common,
      definitionIndex: CS2_CHICKEN_FEED_TOOL_DEFINITION_INDEX
    },
    {
      id: 93,
      type: CS2ItemType.Tool,
      rarityColor: CS2RarityColor.Common,
      definitionIndex: CS2_NAMETAG_TOOL_DEFINITION_INDEX
    },
    {
      id: 94,
      type: CS2ItemType.Pet,
      rarityColor: CS2RarityColor.Rare,
      variantIndex: CS2_PET_EGG_VARIANT_INDEX
    }
  ]
});

describe("isViewerIdSupported", () => {
  it("fails closed when the manifest is absent", () => {
    expect(isViewerIdSupported(undefined, 5)).toBe(false);
  });

  it("supports ids in [0, maxId] that aren't in a hole", () => {
    expect(isViewerIdSupported(catalog, 0)).toBe(true);
    expect(isViewerIdSupported(catalog, 13)).toBe(true);
    expect(isViewerIdSupported(catalog, 100)).toBe(true);
  });

  it("rejects ids above maxId (host on a newer cs2-lib)", () => {
    expect(isViewerIdSupported(catalog, 101)).toBe(false);
  });

  it("rejects ids inside a hole, inclusive of both ends", () => {
    expect(isViewerIdSupported(catalog, 10)).toBe(false);
    expect(isViewerIdSupported(catalog, 11)).toBe(false);
    expect(isViewerIdSupported(catalog, 12)).toBe(false);
    expect(isViewerIdSupported(catalog, 20)).toBe(false);
    expect(isViewerIdSupported(catalog, 9)).toBe(true);
    expect(isViewerIdSupported(catalog, 21)).toBe(true);
  });
});

describe("getViewerItemIds", () => {
  it("returns the weapon id plus every applied sticker id", () => {
    expect(
      getViewerItemIds({
        id: 7,
        stickers: { "0": { id: 30 }, "2": { id: 40 } }
      })
    ).toEqual([7, 30, 40]);
  });

  it("returns the agent id plus every applied patch id", () => {
    expect(getViewerItemIds({ id: 80, patches: { "0": 81, "2": 12 } })).toEqual(
      [80, 81, 12]
    );
  });

  it("returns just the weapon id when there are no stickers", () => {
    expect(getViewerItemIds({ id: 7 })).toEqual([7]);
  });
});

describe("toViewerItem", () => {
  it("passes statTrak and nameTag through to the viewer payload", () => {
    expect(toViewerItem({ id: 7, statTrak: 42, nameTag: "My Gun" })).toEqual({
      id: 7,
      statTrak: 42,
      nameTag: "My Gun"
    });
  });

  it("keeps statTrak: 0 (StatTrak enabled, zero kills)", () => {
    expect(toViewerItem({ id: 7, statTrak: 0 })).toEqual({
      id: 7,
      statTrak: 0
    });
  });

  it("passes patches through to the viewer payload", () => {
    expect(toViewerItem({ id: 80, patches: { "1": 81 } })).toEqual({
      id: 80,
      patches: { "1": 81 }
    });
  });

  it("passes a pet's style and upgrade level through to the viewer payload", () => {
    expect(toViewerItem({ id: 90, style: 5, upgradeLevel: 2 })).toEqual({
      id: 90,
      style: 5,
      upgradeLevel: 2
    });
  });

  it("drops statTrak and nameTag when undefined so the viewer keeps its defaults", () => {
    const viewerItem = toViewerItem({ id: 7 });
    expect(viewerItem).toEqual({ id: 7 });
    expect("statTrak" in viewerItem).toBe(false);
    expect("nameTag" in viewerItem).toBe(false);
  });
});

describe("isViewerItemSupported", () => {
  it("requires the weapon AND all its stickers to be renderable", () => {
    expect(
      isViewerItemSupported(catalog, { id: 5, stickers: { "0": { id: 50 } } })
    ).toBe(true);
    expect(
      isViewerItemSupported(catalog, { id: 5, stickers: { "0": { id: 200 } } })
    ).toBe(false);
    expect(isViewerItemSupported(catalog, { id: 11 })).toBe(false);
  });

  it("fails closed without a manifest", () => {
    expect(isViewerItemSupported(undefined, { id: 5 })).toBe(false);
  });

  it("only offers kinds the viewer renders (weapon/melee/sticker)", () => {
    expect(isViewerItemSupported(catalog, { id: 63 })).toBe(true);
    expect(isViewerItemSupported(catalog, { id: 64 })).toBe(true);
    expect(isViewerItemSupported(catalog, { id: 60 })).toBe(false);
    expect(isViewerItemSupported(catalog, { id: 61 })).toBe(false);
  });

  it("offers pets wherever the viewer renders", () => {
    expect(isViewerItemSupported(catalog, { id: 90 })).toBe(true);
    expect(
      isViewerItemSupported(catalog, { id: 90 }, VIEWER_INSPECT_KINDS)
    ).toBe(true);
  });

  it("offers the pet tools only when asked for the inspect kinds", () => {
    for (const id of [91, 92]) {
      expect(isViewerItemSupported(catalog, { id })).toBe(false);
      expect(isViewerItemSupported(catalog, { id }, VIEWER_INSPECT_KINDS)).toBe(
        true
      );
    }
    expect(
      isViewerItemSupported(catalog, { id: 93 }, VIEWER_INSPECT_KINDS)
    ).toBe(false);
  });

  it("offers agents only when asked for the inspect kinds", () => {
    expect(isViewerItemSupported(catalog, { id: 80 })).toBe(false);
    expect(
      isViewerItemSupported(catalog, { id: 80 }, VIEWER_INSPECT_KINDS)
    ).toBe(true);
  });

  it("requires the agent AND all its patches to be renderable", () => {
    expect(
      isViewerItemSupported(
        catalog,
        { id: 80, patches: { "0": 81 } },
        VIEWER_INSPECT_KINDS
      )
    ).toBe(true);
    expect(
      isViewerItemSupported(
        catalog,
        { id: 80, patches: { "0": 12 } },
        VIEWER_INSPECT_KINDS
      )
    ).toBe(false);
  });

  it("offers gloves a player can wear, painted or team default", () => {
    expect(isViewerItemSupported(gloveCatalog, { id: paintedGlove.id })).toBe(
      true
    );
    expect(
      isViewerItemSupported(gloveCatalog, { id: gloveTeamDefault.id })
    ).toBe(true);
    expect(
      isViewerItemSupported(gloveCatalog, CS2Economy.getById(paintedGlove.id))
    ).toBe(true);
  });

  it("still gates gloves on the manifest", () => {
    expect(
      isViewerItemSupported(
        { maxId: 30_000, holes: [[paintedGlove.id, paintedGlove.id]] },
        { id: paintedGlove.id }
      )
    ).toBe(false);
  });

  it("classifies CS2EconomyItem instances without an economy lookup", () => {
    expect(isViewerItemSupported(catalog, CS2Economy.getById(5))).toBe(true);
    expect(isViewerItemSupported(catalog, CS2Economy.getById(60))).toBe(false);
  });

  it("fails closed for an id the economy doesn't know", () => {
    expect(isViewerItemSupported(catalog, { id: 70 })).toBe(false);
  });
});

describe("getViewerClip", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("plays the breathing idle on an agent", () => {
    expect(getViewerClip({ id: 80 })).toBe(VIEWER_AGENT_IDLE_CLIP);
  });

  it("plays the chicken idle on a pet, and the egg idle on both eggs", () => {
    expect(getViewerClip({ id: 90 })).toBe(VIEWER_PET_IDLE_CLIP);
    expect(getViewerClip({ id: 94 })).toBe(VIEWER_EGG_IDLE_CLIP);
    expect(getViewerClip({ id: 91 })).toBe(VIEWER_EGG_IDLE_CLIP);
  });

  it("plays nothing on the feed bag, a weapon or an unknown item", () => {
    expect(getViewerClip({ id: 92 })).toBeUndefined();
    expect(getViewerClip({ id: 5 })).toBeUndefined();
    expect(getViewerClip({ id: 7 })).toBeUndefined();
  });

  it("plays nothing when the user prefers reduced motion", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)"
    }));
    expect(getViewerClip({ id: 80 })).toBeUndefined();
    expect(getViewerClip({ id: 90 })).toBeUndefined();
  });
});

describe("getViewerPose", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("stands an agent in its team's pose", () => {
    expect(getViewerPose({ id: 80 })).toBe(VIEWER_AGENT_T_POSE);
    expect(getViewerPose({ id: 82 })).toBe(VIEWER_AGENT_CT_POSE);
  });

  it("leaves a pet, a weapon or an unknown item in its own pose", () => {
    expect(getViewerPose({ id: 90 })).toBeUndefined();
    expect(getViewerPose({ id: 5 })).toBeUndefined();
    expect(getViewerPose({ id: 7 })).toBeUndefined();
  });

  it("keeps the pose when the user prefers reduced motion, as it is still", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)"
    }));
    expect(getViewerPose({ id: 80 })).toBe(VIEWER_AGENT_T_POSE);
  });
});

describe("buildViewerSrc", () => {
  it("uses the default viewer base URL and encodes the item", () => {
    const url = new URL(buildViewerSrc({ id: 7 }));
    expect(url.origin + url.pathname).toBe(DEFAULT_VIEWER_EMBED_URL);
    expect(url.searchParams.get("item")).toBe(JSON.stringify({ id: 7 }));
    expect(url.searchParams.has("cdn")).toBe(false);
    expect(url.searchParams.has("key")).toBe(false);
  });

  it("overrides the embed URL when given one (the embed API origin follows it)", () => {
    const url = new URL(
      buildViewerSrc({ id: 7 }, { embedUrl: "https://viewer.example/view" })
    );
    expect(url.origin).toBe("https://viewer.example");
    expect(url.pathname).toBe("/view");
  });

  it("sets ?cdn= only when a cdn base is provided", () => {
    expect(
      new URL(
        buildViewerSrc({ id: 7 }, { cdn: "https://mirror.example/cs2" })
      ).searchParams.get("cdn")
    ).toBe("https://mirror.example/cs2");
    expect(new URL(buildViewerSrc({ id: 7 })).searchParams.has("cdn")).toBe(
      false
    );
  });

  it("sets ?key= when a partner key is provided", () => {
    expect(
      new URL(
        buildViewerSrc({ id: 7 }, { key: "partner-key" })
      ).searchParams.get("key")
    ).toBe("partner-key");
  });

  it("omits the item param when no item is given", () => {
    expect(new URL(buildViewerSrc()).searchParams.has("item")).toBe(false);
  });

  it("sets ?capture= only when capture mode is requested", () => {
    expect(
      new URL(buildViewerSrc({ id: 7 }, { capture: true })).searchParams.has(
        "capture"
      )
    ).toBe(true);
    expect(new URL(buildViewerSrc({ id: 7 })).searchParams.has("capture")).toBe(
      false
    );
  });

  it("sets ?icon= only when icon mode is requested", () => {
    expect(
      new URL(buildViewerSrc({ id: 7 }, { icon: true })).searchParams.has(
        "icon"
      )
    ).toBe(true);
    expect(new URL(buildViewerSrc({ id: 7 })).searchParams.has("icon")).toBe(
      false
    );
  });

  it("adds an agent's pose and idle, or a pet's idle, outside icon and capture mode", () => {
    const itemParam = (
      id: number,
      options?: Parameters<typeof buildViewerSrc>[1]
    ) =>
      JSON.parse(
        ensure(
          new URL(buildViewerSrc({ id }, options)).searchParams.get("item")
        )
      );
    expect(itemParam(80)).toEqual({
      id: 80,
      pose: VIEWER_AGENT_T_POSE,
      clip: VIEWER_AGENT_IDLE_CLIP
    });
    expect(itemParam(90)).toEqual({ id: 90, clip: VIEWER_PET_IDLE_CLIP });
    expect(itemParam(80, { icon: true })).toEqual({ id: 80 });
    expect(itemParam(80, { capture: true })).toEqual({
      id: 80,
      pose: VIEWER_AGENT_T_POSE
    });
    expect(itemParam(90, { capture: true })).toEqual({ id: 90 });
  });
});
