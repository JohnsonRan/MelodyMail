import { Avatar } from "@astryxdesign/core/Avatar";
import { useContainerReveal, useMediaQuery } from "@astryxdesign/core/hooks";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import {
  pixel,
  proportional,
  Table,
  type TableColumn,
  type TablePlugin,
  useTableSelection,
  useTableSelectionState,
} from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";
import { PaperClipIcon, StarIcon } from "@heroicons/react/24/solid";
import {
  type CSSProperties,
  type Dispatch,
  type MouseEvent,
  type SetStateAction,
  useCallback,
  useMemo,
  useRef,
} from "react";
import { useTranslation } from "react-i18next";
import { NARROW } from "../breakpoints";
import type { BulkAction, SwipeAction, SwipeSide } from "./actions";
import { type Folder, type MessageItem, senderName } from "./api";
import { formatListDate } from "./format";
import { RowQuickActions } from "./RowQuickActions";
import { SendStatusLabel } from "./SendStatusLabel";
import { SwipeBackdrop } from "./SwipeBackdrop";
import { isRowItself, useRowGestures } from "./useRowGestures";

type Row = MessageItem & Record<string, unknown>;

const NO_SHRINK = { flexShrink: 0 };

// touch-action: pan-y on the cells (it does not apply to a table row) leaves vertical scrolling
// to the browser and keeps horizontal moves for the row's own gestures. The callout would offer
// to copy the row's text on a long press.
const GESTURE_ROW: CSSProperties = { WebkitTouchCallout: "none" };
const GESTURE_CELL: CSSProperties = { touchAction: "pan-y" };
const OPEN_CELL_STYLE: CSSProperties = { backgroundColor: "var(--color-accent-muted)" };
const STAR_COLOR: CSSProperties = { color: "var(--color-icon-yellow)" };

// The row opens the message; its checkbox only selects it. Under a coarse pointer the whole
// selection cell, at least TOUCH_TARGET wide, selects: the 24 px box gets a 44 px target
// (REQUIREMENTS.md, "Touch target, coarse pointer") and a near miss does not open the message.
const COARSE = "(pointer: coarse)";
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
const TOUCH_TARGET = 44;
// The selection plugin's column: SELECTION_COLUMN_KEY in Astryx's useTableSelection, which the
// package does not export. The phone suite fails if it changes (web/test/mobile.test.ts).
const SELECTION_COLUMN = "__xds_selection";

function selectFromCell(event: MouseEvent<HTMLElement>) {
  if ((event.target as Element).closest("input")) return;
  event.currentTarget.querySelector<HTMLInputElement>("input[type=checkbox]")?.click();
}
const selectCell = { "data-select-cell": "", onClick: selectFromCell };

export function rowElement(id: string): HTMLElement | null {
  return document.querySelector(`[data-message-row="${CSS.escape(id)}"]`);
}

function joinClass(a?: string, b?: string): string | undefined {
  if (a && b) return `${a} ${b}`;
  return a ?? b;
}

/**
 * The message list: Apple Mail / Fastmail-style scannable rows with sender avatar on desktop,
 * inline date on row 1 (maximizing subject/snippet width), cobalt unread dot, warm gold star,
 * CSS-only hover quick actions via useContainerReveal, and phone touch gestures.
 */
export function MessageList({
  messages,
  folder,
  openId,
  onOpen,
  onQuickAction,
  busyRow,
  selected,
  setSelected,
  onCursor,
  selectable = true,
  hasHeader = true,
  tapSelects = false,
  onLongPress,
  swipe,
}: {
  messages: MessageItem[];
  folder: Folder | "search";
  openId: string | null;
  onOpen: (item: MessageItem) => void;
  /** Runs a single-row quick action on desktop hover (archive, trash, star, read/unread). */
  onQuickAction?: (action: BulkAction, item: MessageItem) => void;
  /** The row and action currently running via quick action, for per-button loading state. */
  busyRow?: { id: string; action: string } | null;
  selected: Set<string>;
  setSelected: Dispatch<SetStateAction<Set<string>>>;
  onCursor: (index: number) => void;
  /** Whether the selection column shows; a phone shows it only in selection mode. */
  selectable?: boolean;
  /** Whether the column header row shows; a phone hides it outside selection mode. */
  hasHeader?: boolean;
  /** A tap on a row toggles its selection instead of opening it (phone selection mode). */
  tapSelects?: boolean;
  /** A 500 ms press on a row (phone, coarse pointer); without it the row has no gestures. */
  onLongPress?: (item: MessageItem) => void;
  /** Swipe actions by side, and what runs one; without them a row does not swipe. */
  swipe?: {
    actions: Partial<Record<SwipeSide, SwipeAction>>;
    run: (item: MessageItem, action: SwipeAction) => Promise<boolean>;
  };
}) {
  const { t, i18n } = useTranslation();
  const compact = useMediaQuery(NARROW);
  const coarse = useMediaQuery(COARSE);
  const rows = messages as Row[];
  const reduceMotion = useMediaQuery(REDUCED_MOTION);
  const host = useRef<HTMLDivElement>(null);
  const hoverActionsOn = !compact && !coarse && onQuickAction !== undefined;
  const { getContainerProps, getContentRevealProps } = useContainerReveal({
    isEnabled: hoverActionsOn,
  });
  const containerReveal = useMemo(
    () => (hoverActionsOn ? getContainerProps() : null),
    [getContainerProps, hoverActionsOn],
  );
  const { gestures, view } = useRowGestures<MessageItem>({
    enabled: onLongPress !== undefined && !tapSelects,
    onLongPress: (item) => onLongPress?.(item),
    swipe: swipe && {
      actionFor: (_, side) => swipe.actions[side] ?? null,
      run: (item, action) => swipe.run(item, action as SwipeAction),
      reduceMotion,
      host,
    },
  });
  const { selectionConfig } = useTableSelectionState<Row>({
    data: rows,
    idKey: "id",
    selectedKeys: selected,
    setSelectedKeys: setSelected,
  });
  const selection = useTableSelection<Row>({
    ...selectionConfig,
    getRowLabel: (item) => `${senderName(item.from)}: ${item.subject ?? t("mail.noSubject")}`,
    hasRowHighlight: false,
  });

  const toggle = useCallback(
    (id: string) =>
      setSelected((prev) => {
        const next = new Set(prev);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
    [setSelected],
  );

  const rowBehaviour = useMemo<TablePlugin<Row>>(
    () => ({
      transformColumns: (columns) =>
        coarse
          ? columns.map((c) =>
              c.key === SELECTION_COLUMN ? { ...c, width: pixel(TOUCH_TARGET) } : c,
            )
          : columns,
      transformHeaderCell: (props, column) =>
        coarse && column.key === SELECTION_COLUMN
          ? {
              ...props,
              htmlProps: {
                ...props.htmlProps,
                ...selectCell,
                style: { ...props.htmlProps.style, height: TOUCH_TARGET },
              },
            }
          : props,
      transformBodyRow: (props, item) => ({
        ...props,
        htmlProps: {
          ...props.htmlProps,
          className: joinClass(props.htmlProps.className, containerReveal?.className),
          ...(onLongPress && gestures.bind(item)),
          style: {
            ...props.htmlProps.style,
            ...containerReveal?.style,
            ...(onLongPress ? GESTURE_ROW : undefined),
          },
          tabIndex: 0,
          "data-message-row": item.id,
          "aria-current": item.id === openId ? true : undefined,
          onFocus: () => onCursor(messages.indexOf(item)),
          onClick: (event) => {
            if (gestures.swallowClick() || !isRowItself(event)) return;
            if (tapSelects) toggle(item.id);
            else onOpen(item);
          },
          onKeyDown: (event) => {
            if (event.key !== "Enter" || !isRowItself(event)) return;
            event.preventDefault();
            if (tapSelects) toggle(item.id);
            else onOpen(item);
          },
        },
      }),
      transformBodyCell: (props, column, item) => {
        const htmlProps = { ...props.htmlProps };
        if (item.id === openId) htmlProps.style = { ...htmlProps.style, ...OPEN_CELL_STYLE };
        if (onLongPress) htmlProps.style = { ...htmlProps.style, ...GESTURE_CELL };
        if (coarse && column.key === SELECTION_COLUMN) Object.assign(htmlProps, selectCell);
        return { ...props, htmlProps };
      },
    }),
    [
      coarse,
      containerReveal,
      gestures,
      messages,
      onCursor,
      onLongPress,
      onOpen,
      openId,
      tapSelects,
      toggle,
    ],
  );

  const columns = useMemo<TableColumn<Row>[]>(() => {
    const hideOnHover = hoverActionsOn
      ? getContentRevealProps({ isRevealInverted: true, isLayoutPreserved: true })
      : null;
    const showOnHover = hoverActionsOn ? getContentRevealProps({ isLayoutPreserved: true }) : null;

    return [
      {
        key: "message",
        // Keep the accessible columnheader name ("Message") for screen readers and tests while
        // removing the spreadsheet-like visible label above the inbox rows.
        header: <VisuallyHidden>{t("mail.message")}</VisuallyHidden>,
        width: proportional(1, { minWidth: 200 }),
        renderCell: (item) => {
          const sender =
            item.direction === "out"
              ? t("mail.toLine", { to: item.to ?? "" })
              : senderName(item.from);
          const avatarName =
            item.direction === "out" ? item.to?.split(",")[0]?.trim() || sender : sender;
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
                    <span
                      className={hideOnHover?.className}
                      style={{
                        ...hideOnHover?.style,
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "var(--spacing-1)",
                        flexShrink: 0,
                      }}
                    >
                      {item.hasAttachments && (
                        <Icon
                          icon={PaperClipIcon}
                          size="sm"
                          color="secondary"
                          label={t("mail.hasAttachments")}
                        />
                      )}
                      {item.starred && (
                        <span style={STAR_COLOR}>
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
                        busyAction={busyRow?.id === item.id ? busyRow.action : null}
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
        },
      },
    ];
  }, [
    busyRow,
    compact,
    folder,
    getContentRevealProps,
    hoverActionsOn,
    i18n.language,
    onQuickAction,
    t,
  ]);

  return (
    <div ref={host} className="mail-swipe-host" data-headless={!hasHeader}>
      <Table<Row>
        data={rows}
        columns={columns}
        idKey="id"
        plugins={selectable ? { selection, rowBehaviour } : { rowBehaviour }}
        density="balanced"
        dividers="rows"
        hasHover
        verticalAlign="top"
      />
      {/* After the table: the table's first-child margin must keep applying to the table. */}
      {view && <SwipeBackdrop view={view} />}
    </div>
  );
}
