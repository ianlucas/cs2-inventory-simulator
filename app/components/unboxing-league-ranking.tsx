/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Ian Lucas. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
  faCaretDown,
  faCaretUp,
  faUsers
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { CS2Economy } from "@ianlucas/cs2-lib";
import clsx from "clsx";
import { getSoundProps } from "~/interface-sounds";
import type { loader } from "~/routes/community._index";
import type { SerializeFrom } from "~/shared/misc";
import { format, formatCompact, formatSimulatorDollars } from "~/shared/number";
import { usePreferences, useTranslate } from "./app-context";
import { useNameItemString } from "./hooks/use-name-item";
import { ItemImage } from "./item-image";

type RankingData = SerializeFrom<typeof loader>["league"]["thisWeek"];

type RowData = RankingData["rows"][number];

const ROW_ANIMATION_STAGGER_MS = 60;

// Rank, movement, avatar, name, best drop and profit, shared by the column
// headers and the rows so they line up. The best drop hides on narrow screens.
const ROW_GRID =
  "grid grid-cols-[2.5rem_2.5rem_1.5rem_1fr_5rem] items-center gap-2 px-3 sm:grid-cols-[2.5rem_2.5rem_1.5rem_1fr_auto_5rem]";

// This week takes the CT side of the in-game scoreboard, last week the T side.
const RANKING_KINDS = {
  lastWeek: {
    accent: "text-t",
    panel:
      "border-t-4 border-[rgb(214_180_45/0.562)] bg-linear-to-b from-[rgb(100_81_6/0.5)] via-[rgb(100_81_6/0.35)] to-[rgb(100_81_6/0.15)]",
    title: "CommunityLastWeek",
    viewer: "bg-[rgb(214_180_45/0.3)]"
  },
  thisWeek: {
    accent: "text-ct",
    panel:
      "border-t-4 border-[rgb(48_147_234/0.679)] bg-linear-to-b from-[rgb(29_86_135/0.422)] via-[rgb(29_86_135/0.3)] to-[rgb(5_66_120/0.15)]",
    title: "CommunityThisWeek",
    viewer: "bg-[rgb(48_147_234/0.35)]"
  }
} as const;

const MEDAL_STYLES: Record<number, string> = {
  1: "from-yellow-100 via-amber-300 to-amber-600 text-amber-950",
  2: "from-white via-zinc-300 to-zinc-500 text-zinc-900",
  3: "from-orange-200 via-orange-400 to-orange-800 text-orange-950"
};

function RankBadge({ rank }: { rank: number }) {
  const { lang } = usePreferences();
  const medal = MEDAL_STYLES[rank];
  return medal !== undefined ? (
    <span
      className={clsx(
        "font-display flex size-6 items-center justify-center bg-linear-to-b text-xs font-bold [clip-path:polygon(50%_0,100%_25%,100%_75%,50%_100%,0_75%,0_25%)]",
        medal
      )}
    >
      {rank}
    </span>
  ) : (
    <span className="font-display text-neutral-300 tabular-nums">
      {formatCompact(rank, lang)}
    </span>
  );
}

function RankMovement({
  previousRank,
  rank
}: {
  previousRank: number | null;
  rank: number;
}) {
  const translate = useTranslate();
  const { lang } = usePreferences();
  const delta = previousRank === null ? undefined : previousRank - rank;
  return delta === undefined ? (
    <span className="text-sky-300">{translate("CommunityNew")}</span>
  ) : delta > 0 ? (
    <span className="flex items-center gap-0.5 text-green-400">
      <FontAwesomeIcon className="h-3" icon={faCaretUp} />
      {formatCompact(delta, lang)}
    </span>
  ) : delta < 0 ? (
    <span className="flex items-center gap-0.5 text-red-400">
      <FontAwesomeIcon className="h-3" icon={faCaretDown} />
      {formatCompact(-delta, lang)}
    </span>
  ) : (
    <span className="text-neutral-500">–</span>
  );
}

export function Profit({
  className,
  value
}: {
  className?: string;
  value: number;
}) {
  const { lang } = usePreferences();
  return (
    <span
      className={clsx(
        "font-display tabular-nums",
        value < 0 ? "text-red-400" : "text-emerald-400",
        className
      )}
    >
      {formatSimulatorDollars(value, lang, true)}
    </span>
  );
}

export function BestDrop({
  drop,
  payoutClassName
}: {
  drop: RowData["bestDrop"];
  payoutClassName?: string;
}) {
  const translate = useTranslate();
  const nameItemString = useNameItemString();
  const { lang } = usePreferences();
  const item = CS2Economy.items.get(drop.itemId);
  const name =
    item !== undefined
      ? [
          drop.statTrak && translate("InventoryItemStatTrak"),
          drop.souvenir && translate("InventoryItemSouvenir"),
          nameItemString(item)
        ]
          .filter(Boolean)
          .join(" ")
      : undefined;
  return (
    <span
      className="flex shrink-0 items-center gap-2.5"
      title={
        name !== undefined
          ? `${translate("CommunityBestDrop")}: ${name}`
          : translate("CommunityBestDrop")
      }
    >
      {item !== undefined && (
        <span
          className="flex rounded-xs border border-b-2 border-white/15 bg-black/30 px-1"
          style={{ borderBottomColor: item.rarityColor }}
        >
          <ItemImage className="h-7" item={item} lazy wear={drop.wear} />
        </span>
      )}
      <span
        className={clsx(
          "font-display text-amber-200 tabular-nums",
          payoutClassName
        )}
      >
        {formatSimulatorDollars(drop.payout, lang)}
      </span>
    </span>
  );
}

function RankingRow({
  animationIndex,
  hasMovement,
  isViewer,
  row,
  viewerClassName
}: {
  animationIndex: number;
  hasMovement: boolean;
  isViewer: boolean;
  row: RowData;
  viewerClassName: string;
}) {
  return (
    <li
      className="motion-safe:animate-community-row-in"
      style={{
        animationDelay: `${animationIndex * ROW_ANIMATION_STAGGER_MS}ms`
      }}
    >
      <a
        className={clsx(
          ROW_GRID,
          "py-1 text-sm transition-colors hover:bg-white/15",
          isViewer && [viewerClassName, "font-bold"]
        )}
        href={`/profiles/${row.userId}`}
        rel="noopener noreferrer"
        target="_blank"
        {...getSoundProps({ hover: "submenu_rollover" })}
      >
        <span className="flex justify-center">
          <RankBadge rank={row.rank} />
        </span>
        <span className="font-display flex justify-center text-xs font-semibold tabular-nums">
          {hasMovement && (
            <RankMovement previousRank={row.previousRank} rank={row.rank} />
          )}
        </span>
        <img
          alt={row.name}
          className="size-6 rounded-xs"
          draggable={false}
          src={row.avatar}
        />
        <span className="truncate text-white" title={row.name}>
          {row.name}
        </span>
        <span className="hidden sm:flex">
          <BestDrop drop={row.bestDrop} payoutClassName="w-14 text-xs" />
        </span>
        <Profit className="text-right" value={row.profit} />
      </a>
    </li>
  );
}

export function UnboxingLeagueRanking({
  isViewerPrivate,
  kind,
  order,
  ranking: { hasMovement, rankedCount, rows, viewer }
}: {
  isViewerPrivate: boolean;
  kind: keyof typeof RANKING_KINDS;
  order: number;
  ranking: RankingData;
}) {
  const translate = useTranslate();
  const { lang } = usePreferences();
  const { accent, panel, title, viewer: viewerClassName } = RANKING_KINDS[kind];
  const showMovement = kind === "thisWeek" && hasMovement;
  const isViewerOnTop =
    viewer != null && rows.some((row) => row.userId === viewer.userId);
  // Rankings slide in one after another, as do their rows.
  const firstAnimationIndex = order * (rows.length + 1);

  return (
    <section className={clsx("text-white", panel)}>
      <header className="flex items-baseline justify-between px-3 pt-2 pb-1">
        <h2
          className={clsx("font-display text-lg font-bold uppercase", accent)}
        >
          {translate(title)}
        </h2>
        <span className="font-display flex items-center gap-1.5 text-xs text-neutral-400 tabular-nums">
          <FontAwesomeIcon className="h-3" icon={faUsers} />
          {format(rankedCount, lang)}
        </span>
      </header>
      <div
        className={clsx(
          ROW_GRID,
          "font-display border-y border-white/10 bg-black/30 py-1 text-[11px] text-neutral-400 uppercase"
        )}
      >
        <span className="text-center">#</span>
        <span />
        <span />
        <span>{translate("CommunityPlayer")}</span>
        <span className="hidden sm:block">
          {translate("CommunityBestDrop")}
        </span>
        <span className="text-right">{translate("CommunityProfit")}</span>
      </div>
      {rows.length > 0 ? (
        <ol className="[&>li:nth-child(even)]:bg-black/15">
          {rows.map((row, rowIndex) => (
            <RankingRow
              animationIndex={firstAnimationIndex + rowIndex}
              hasMovement={showMovement}
              isViewer={row.userId === viewer?.userId}
              key={row.userId}
              row={row}
              viewerClassName={viewerClassName}
            />
          ))}
          {viewer != null && !isViewerOnTop && (
            <>
              <li className="h-px bg-white/20" />
              <RankingRow
                animationIndex={firstAnimationIndex + rows.length}
                hasMovement={showMovement}
                isViewer
                row={viewer}
                viewerClassName={viewerClassName}
              />
            </>
          )}
        </ol>
      ) : (
        <p className="px-3 py-6 text-center text-sm text-neutral-300">
          {translate("CommunityEmpty")}
        </p>
      )}
      {viewer === null && isViewerPrivate && (
        <p className="border-t border-white/10 px-3 py-2 text-center text-xs text-neutral-400">
          {translate("CommunityProfilePrivate")}
        </p>
      )}
    </section>
  );
}
