import { Avatar } from "@astryxdesign/core/Avatar";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";
import { PaperClipIcon, StarIcon } from "@heroicons/react/24/solid";
import { type CSSProperties, memo } from "react";
import { useTranslation } from "react-i18next";
import type { BulkAction } from "./actions";
import { type Folder, type MessageItem, senderName } from "./api";
import { formatListDate } from "./format";
import { RowQuickActions } from "./RowQuickActions";
import { SendStatusLabel } from "./SendStatusLabel";

const NO_SHRINK: CSSProperties = { flexShrink: 0 };

type RevealProps = { className?: string; style?: CSSProperties } | null;

/** One scannable row cell: desktop sender avatar, line 1 sender/meta/actions, subject, snippet. */
export const MessageRowContent = memo(function MessageRowContent({
  item,
  folder,
  compact,
  hoverActionsOn,
  busyAction,
  hideOnHover,
  showOnHover,
  onQuickAction,
}: {
  item: MessageItem;
  folder: Folder | "search";
  compact: boolean;
  hoverActionsOn: boolean;
  busyAction: string | null;
  hideOnHover: RevealProps;
  showOnHover: RevealProps;
  onQuickAction?: (action: BulkAction, item: MessageItem) => void;
}) {
  const { t, i18n } = useTranslation();
  const sender =
    item.direction === "out" ? t("mail.toLine", { to: item.to ?? "" }) : senderName(item.from);
  const avatarName = item.direction === "out" ? item.to?.split(",")[0]?.trim() || sender : sender;
  const metaClass = hideOnHover?.className
    ? `mail-row-meta ${hideOnHover.className}`
    : "mail-row-meta";

  return (
    <HStack gap={3} vAlign="start">
      {!compact && (
        <StackItem style={NO_SHRINK}>
          <Avatar name={avatarName} size={32} tooltip={false} />
        </StackItem>
      )}
      <StackItem size="fill">
        <VStack gap={0.5}>
          <div className="mail-row-top">
            {!item.read && (
              <>
                <span className="mail-unread-dot" aria-hidden="true" />
                <VisuallyHidden>{t("mail.unread")}</VisuallyHidden>
              </>
            )}
            <StackItem size="fill">
              <Text
                maxLines={1}
                weight={item.read ? "normal" : "semibold"}
                color={item.read ? "secondary" : "primary"}
              >
                {sender}
              </Text>
            </StackItem>
            {item.direction === "out" && (
              <StackItem style={NO_SHRINK}>
                <SendStatusLabel status={item.status} />
              </StackItem>
            )}
            <span className={metaClass} style={hideOnHover?.style}>
              {item.hasAttachments && (
                <Icon
                  icon={PaperClipIcon}
                  size="sm"
                  color="secondary"
                  label={t("mail.hasAttachments")}
                />
              )}
              {item.starred && (
                <span className="mail-star-icon">
                  <Icon icon={StarIcon} size="sm" label={t("mail.starred")} />
                </span>
              )}
              <Text
                type="supporting"
                color={item.read ? "secondary" : "accent"}
                weight={item.read ? "normal" : "semibold"}
                textWrap="nowrap"
                hasTabularNumbers
              >
                {formatListDate(item.receivedAt, i18n.language)}
              </Text>
            </span>
            {hoverActionsOn && onQuickAction && (
              <RowQuickActions
                item={item}
                folder={folder}
                busyAction={busyAction}
                className={showOnHover?.className}
                style={showOnHover?.style}
                onAction={onQuickAction}
              />
            )}
          </div>
          <Text maxLines={1} weight={item.read ? "normal" : "semibold"}>
            {item.subject || t("mail.noSubject")}
          </Text>
          <Text maxLines={1} type="supporting" color="secondary">
            {(item.status === "parsed" || item.direction === "out") && item.snippet
              ? item.snippet
              : t("mail.noPreview")}
          </Text>
        </VStack>
      </StackItem>
    </HStack>
  );
});
