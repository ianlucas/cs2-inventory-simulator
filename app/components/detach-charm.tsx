/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Ian Lucas. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
  assert,
  CS2BaseInventoryItem,
  CS2Economy,
  CS2EconomyItem,
  CS2InventoryItem,
  ensure
} from "@ianlucas/cs2-lib";
import { useToggle } from "@uidotdev/usehooks";
import { useState } from "react";
import { createPortal } from "react-dom";
import { ClientOnly } from "remix-utils/client-only";
import { useInventoryItem } from "~/components/hooks/use-inventory-item";
import { useNameItemString } from "~/components/hooks/use-name-item";
import { useSync } from "~/components/hooks/use-sync";
import { SyncAction } from "~/data/sync";
import { range } from "~/shared/number";
import { playSound } from "~/sound.client";
import { useInventory, useTranslate } from "./app-context";
import { HoldButton } from "./hold-button";
import { useCraftShortcutMaxQuantity } from "./hooks/use-craft-shortcut-max-quantity";
import { useViewer } from "./hooks/use-viewer";
import { useOpensIn3d } from "./hooks/use-viewer-availability";
import { useViewerStatus } from "./hooks/use-viewer-status";
import { ItemEditor, ItemEditorAttributes } from "./item-editor";
import { ItemImage } from "./item-image";
import { Modal, ModalHeader } from "./modal";
import { ModalButton } from "./modal-button";
import { Overlay } from "./overlay";
import { Select } from "./select";
import { UseItemFooter } from "./use-item-footer";
import { UseItemHeader } from "./use-item-header";
import { ViewerOverlay } from "./viewer-overlay";

const DETACH_CHARM_HOLD_MS = 1500;
const PACK_MAX_QUANTITY = 20;

interface DetachCharmProps {
  onClose: () => void;
  uid: number;
}

function useDetachCharmAction({ onClose, uid }: DetachCharmProps) {
  const [inventory, setInventory] = useInventory();
  const sync = useSync();
  const item = useInventoryItem(uid);
  const charges = inventory.getCharmDetachmentCharges();
  const canDetach = !inventory.isFull() || charges === 1;

  function handleDetach() {
    const [slot] = item.someKeychains()[0] ?? [];
    if (slot === undefined || !canDetach) {
      return;
    }
    setInventory(inventory.removeItemKeychain(uid, slot));
    sync({ type: SyncAction.RemoveItemKeychain, targetUid: uid, slot });
    playSound("inventory_item_pickup");
    onClose();
  }

  return { canDetach, charges, handleDetach, item };
}

function DetachCharmHeader({
  charges,
  item
}: {
  charges: number;
  item: CS2InventoryItem;
}) {
  const translate = useTranslate();
  const nameItemString = useNameItemString();
  return (
    <UseItemHeader
      actionDesc={translate("DetachCharmUseOn")}
      actionItem={nameItemString(item)}
      title={translate("InventoryItemDetachCharm")}
      warning={translate("DetachCharmWarn", String(charges))}
    />
  );
}

export function DetachCharmAddPack({
  onAdd,
  packItem
}: {
  onAdd: () => void;
  packItem: CS2EconomyItem;
}) {
  const translate = useTranslate();
  const sync = useSync();
  const [inventory, setInventory] = useInventory();
  const [amount, setAmount] = useState("1");
  const [isCrafting, toggleIsCrafting] = useToggle(false);
  const [attributes, setAttributes] = useState<ItemEditorAttributes>();

  const maxQuantity = useCraftShortcutMaxQuantity(packItem, PACK_MAX_QUANTITY);
  const quantity = Math.min(Number(amount), maxQuantity);

  function handleClose() {
    toggleIsCrafting();
  }

  function handleCraft() {
    assert(attributes);
    const inventoryItem = { id: packItem.id };
    range(attributes.quantity).forEach(() => {
      setInventory(inventory.add(inventoryItem));
      sync({
        type: SyncAction.Add,
        item: inventoryItem
      });
    });
    onAdd();
  }

  return maxQuantity === 0 ? null : (
    <div className="mr-2 flex items-center gap-2 border-r border-r-white/10 pr-4">
      <Select
        direction="up"
        value={String(quantity)}
        onChange={setAmount}
        options={range(maxQuantity).map((n) => ({
          value: (n + 1).toString()
        }))}
        noMaxHeight
        className="pointer-events-auto min-w-16"
        optionsStyles="max-h-64 overflow-y-scroll"
      />
      <ModalButton
        children={translate("CaseAdd")}
        variant="primary"
        onClick={handleClose}
      />
      {isCrafting && (
        <Modal className="w-fit">
          <ModalHeader
            title={translate("CraftConfirmHeader")}
            onClose={handleClose}
          />
          <ItemEditor
            className="px-4"
            defaultQuantity={quantity}
            item={packItem}
            maxQuantity={maxQuantity}
            onChange={setAttributes}
          />
          <div className="my-6 flex justify-center gap-2">
            <ModalButton
              children={translate("EditorCancel")}
              onClick={handleClose}
              variant="secondary"
            />
            <ModalButton
              children={translate("EditorCraft")}
              disabled={attributes === undefined}
              onClick={handleCraft}
              variant="primary"
            />
          </div>
        </Modal>
      )}
    </div>
  );
}

function DetachCharmFooter({
  canDetach,
  charges,
  className,
  item,
  onClose,
  onDetach
}: {
  canDetach: boolean;
  charges: number;
  className?: string;
  item: CS2InventoryItem;
  onClose: () => void;
  onDetach: () => void;
}) {
  const translate = useTranslate();
  const nameItemString = useNameItemString();
  const needsPack = charges === 0;
  const packItem = ensure(
    CS2Economy.itemsAsArray.find((item) => item.isCharmDetachmentPack())
  );
  return (
    <UseItemFooter
      className={className}
      left={
        needsPack ? (
          <div className="font-display flex items-center gap-2 text-lg">
            <ItemImage className="h-14" item={item} />
            <span>
              {translate("CaseNeed")}{" "}
              <strong>{nameItemString(packItem)}</strong>
            </span>
          </div>
        ) : (
          !canDetach && (
            <div className="font-display text-lg">
              {translate("HeaderCraftInventoryFull")}
            </div>
          )
        )
      }
      right={
        <>
          {needsPack ? (
            <DetachCharmAddPack onAdd={onClose} packItem={packItem} />
          ) : (
            <HoldButton
              disabled={!canDetach}
              durationMs={DETACH_CHARM_HOLD_MS}
              onHold={onDetach}
              tooltip={translate("DetachCharmHint")}
            >
              {translate("DetachCharmConfirm")}
            </HoldButton>
          )}
          <ModalButton
            children={translate("DetachCharmClose")}
            onClick={onClose}
            variant="secondary"
          />
        </>
      }
    />
  );
}

function DetachCharm3d({ onClose, uid }: DetachCharmProps) {
  const { canDetach, charges, handleDetach, item } = useDetachCharmAction({
    onClose,
    uid
  });
  const [initialItem] = useState<CS2BaseInventoryItem>(() => ({
    id: item.id,
    seed: item.seed,
    wear: item.wear,
    statTrak: item.statTrak,
    nameTag: item.nameTag,
    stickers: CS2InventoryItem.stickersFromArray(
      CS2InventoryItem.stickersToArray(
        Object.fromEntries(item.someStickers()),
        item.getStickerSchemaCount()
      )
    ),
    keychains: Object.fromEntries(item.someKeychains())
  }));
  const { api, viewerProps } = useViewer({ item: initialItem });

  const viewerStatus = useViewerStatus(api);

  if (viewerStatus.isUnavailable) {
    return <DetachCharm2d onClose={onClose} uid={uid} />;
  }

  return (
    <ViewerOverlay
      header={<DetachCharmHeader charges={charges} item={item} />}
      viewerProps={viewerProps}
    >
      <div className="pointer-events-none absolute bottom-8 left-0 w-full">
        <DetachCharmFooter
          canDetach={canDetach}
          charges={charges}
          item={item}
          onClose={onClose}
          onDetach={handleDetach}
        />
      </div>
    </ViewerOverlay>
  );
}

function DetachCharm2d({ onClose, uid }: DetachCharmProps) {
  const { canDetach, charges, handleDetach, item } = useDetachCharmAction({
    onClose,
    uid
  });

  return (
    <ClientOnly
      children={() =>
        createPortal(
          <Overlay>
            <DetachCharmHeader charges={charges} item={item} />
            <div className="text-center">
              <div className="relative mx-auto inline-block">
                <ItemImage className="m-auto my-8 max-w-lg" item={item} />
                <div className="absolute bottom-0 left-0 flex items-center justify-center">
                  {item.someKeychains().map(([slot, { id }]) => (
                    <ItemImage
                      key={slot}
                      className="w-32"
                      item={CS2Economy.getById(id)}
                    />
                  ))}
                </div>
              </div>
            </div>
            <DetachCharmFooter
              canDetach={canDetach}
              charges={charges}
              item={item}
              onClose={onClose}
              onDetach={handleDetach}
            />
          </Overlay>,
          document.body
        )
      }
    />
  );
}

export function DetachCharm(props: DetachCharmProps) {
  const item = useInventoryItem(props.uid);
  const opensIn3d = useOpensIn3d(item);
  return opensIn3d ? (
    <DetachCharm3d {...props} />
  ) : (
    <DetachCharm2d {...props} />
  );
}
