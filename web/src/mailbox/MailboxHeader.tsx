import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { HStack, LayoutHeader, VStack } from "@astryxdesign/core/Layout";
import { Heading } from "@astryxdesign/core/Text";
import { ArrowPathIcon } from "@heroicons/react/24/outline";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { BulkAction } from "./actions";
import type { Folder, MessageItem } from "./api";
import { BulkBar } from "./BulkBar";
import { SelectAllBanner } from "./SelectAllBanner";
import type { useFolderRuns } from "./useFolderRuns";

type FolderRuns = ReturnType<typeof useFolderRuns>;

/** Folder title row, refresh/select controls, bulk toolbar and select-all-matching banner. */
export function MailboxHeader({
  title,
  folder,
  compact,
  selecting,
  phoneSelecting,
  selectedCount,
  chosen,
  loaded,
  busy,
  runs,
  folderNote,
  onRefresh,
  onToggleSelecting,
  onBulk,
  onDeleteForever,
  onClearSelection,
}: {
  title: string;
  folder: Folder | "search";
  compact: boolean;
  selecting: boolean;
  phoneSelecting: boolean;
  selectedCount: number;
  chosen: MessageItem[];
  loaded: number;
  busy: string | null;
  runs: FolderRuns;
  folderNote: ReactNode;
  onRefresh: () => void;
  onToggleSelecting: () => void;
  onBulk: (action: BulkAction) => void;
  onDeleteForever: () => void;
  onClearSelection: () => void;
}) {
  const { t } = useTranslation();
  return (
    <LayoutHeader hasDivider padding={3} paddingBlockEnd={2}>
      <VStack gap={1.5} hAlign="stretch">
        <HStack hAlign="between" vAlign="center" gap={3}>
          <Heading level={1}>{title}</Heading>
          <HStack gap={1} vAlign="center">
            <IconButton
              label={t("mail.refresh")}
              tooltip={t("mail.refresh")}
              icon={<Icon icon={ArrowPathIcon} />}
              variant="ghost"
              size={compact ? "md" : "sm"}
              isDisabled={runs.looping}
              onClick={onRefresh}
            />
            {compact && (
              <Button
                label={selecting ? t("mail.selectDone") : t("mail.select")}
                variant="ghost"
                onClick={onToggleSelecting}
              />
            )}
          </HStack>
        </HStack>
        {!compact || phoneSelecting ? (
          <>
            <BulkBar
              count={runs.whole ? runs.whole.total : selectedCount}
              folder={folder}
              whole={runs.whole !== null}
              allStarred={chosen.length > 0 && chosen.every((m) => m.starred)}
              allRead={chosen.length > 0 && chosen.every((m) => m.read)}
              busy={busy}
              onAction={onBulk}
              onDeleteForever={onDeleteForever}
              idle={folderNote}
            />
            <SelectAllBanner
              folderName={title}
              loaded={loaded}
              offer={runs.offer}
              whole={runs.whole}
              progress={runs.request ? null : runs.progress}
              onSelectAll={runs.selectWhole}
              onClear={onClearSelection}
              onStop={runs.stopLoop}
            />
          </>
        ) : (
          folderNote
        )}
      </VStack>
    </LayoutHeader>
  );
}
