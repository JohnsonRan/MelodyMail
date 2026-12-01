import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import {
  ArchiveBoxIcon,
  ArrowUturnLeftIcon,
  EnvelopeIcon,
  EnvelopeOpenIcon,
  InboxArrowDownIcon,
  StarIcon as StarOutline,
  TrashIcon,
} from "@heroicons/react/24/outline";
import { StarIcon } from "@heroicons/react/24/solid";
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import type { BulkAction } from "./actions";
import type { Folder, MessageItem } from "./api";

const STAR_COLOR: CSSProperties = { color: "var(--color-icon-yellow)" };

/**
 * Single-row desktop hover quick actions, revealed via Astryx's CSS-only useContainerReveal
 * without triggering React re-renders. Respects each folder's allowed transitions (Spam never
 * offers Archive or Move to Trash) and shows per-action loading feedback.
 */
export function RowQuickActions({
  item,
  folder,
  busyAction,
  className,
  style,
  onAction,
}: {
  item: MessageItem;
  folder: Folder | "search";
  /** The action currently running on this row, or null. */
  busyAction: string | null;
  className?: string;
  style?: CSSProperties;
  onAction: (action: BulkAction, item: MessageItem) => void;
}) {
  const { t } = useTranslation();
  const inTrash = folder === "trash";
  const inSpam = folder === "spam";
  const isArchived = folder === "archive" || item.archived;
  return (
    <span
      className={className ? `mail-row-actions ${className}` : "mail-row-actions"}
      style={style}
    >
      {inSpam && (
        <IconButton
          label={t("mail.notSpam")}
          tooltip={t("mail.notSpam")}
          icon={<Icon icon={InboxArrowDownIcon} />}
          variant="ghost"
          size="sm"
          isLoading={busyAction === "notSpam"}
          onClick={() => onAction("notSpam", item)}
        />
      )}
      {!inTrash && !inSpam && (
        <IconButton
          label={isArchived ? t("mail.moveToInbox") : t("mail.archive")}
          tooltip={isArchived ? t("mail.moveToInbox") : t("mail.archive")}
          icon={<Icon icon={isArchived ? InboxArrowDownIcon : ArchiveBoxIcon} />}
          variant="ghost"
          size="sm"
          isLoading={busyAction === "archive" || busyAction === "unarchive"}
          onClick={() => onAction(isArchived ? "unarchive" : "archive", item)}
        />
      )}
      {inTrash && (
        <IconButton
          label={t("mail.restore")}
          tooltip={t("mail.restore")}
          icon={<Icon icon={ArrowUturnLeftIcon} />}
          variant="ghost"
          size="sm"
          isLoading={busyAction === "restore"}
          onClick={() => onAction("restore", item)}
        />
      )}
      {!inTrash && !inSpam && (
        <IconButton
          label={t("mail.trash")}
          tooltip={t("mail.trash")}
          icon={<Icon icon={TrashIcon} />}
          variant="ghost"
          size="sm"
          isLoading={busyAction === "trash"}
          onClick={() => onAction("trash", item)}
        />
      )}
      <IconButton
        label={item.read ? t("mail.markUnread") : t("mail.markRead")}
        tooltip={item.read ? t("mail.markUnread") : t("mail.markRead")}
        icon={<Icon icon={item.read ? EnvelopeIcon : EnvelopeOpenIcon} />}
        variant="ghost"
        size="sm"
        isLoading={busyAction === "read" || busyAction === "unread"}
        onClick={() => onAction(item.read ? "unread" : "read", item)}
      />
      <IconButton
        label={item.starred ? t("mail.unstar") : t("mail.star")}
        tooltip={item.starred ? t("mail.unstar") : t("mail.star")}
        icon={
          <span style={item.starred ? STAR_COLOR : undefined}>
            <Icon icon={item.starred ? StarIcon : StarOutline} />
          </span>
        }
        variant="ghost"
        size="sm"
        isLoading={busyAction === "star" || busyAction === "unstar"}
        onClick={() => onAction(item.starred ? "unstar" : "star", item)}
      />
    </span>
  );
}
