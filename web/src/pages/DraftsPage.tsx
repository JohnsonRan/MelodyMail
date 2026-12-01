import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Center } from "@astryxdesign/core/Center";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { Icon } from "@astryxdesign/core/Icon";
import { Layout, LayoutContent, LayoutHeader, VStack } from "@astryxdesign/core/Layout";
import { List, ListItem } from "@astryxdesign/core/List";
import { Heading, Text } from "@astryxdesign/core/Text";
import { DocumentTextIcon } from "@heroicons/react/24/outline";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { NARROW } from "../breakpoints";
import { PhoneComposeFab, SplitPane } from "../components/SplitPane";
import { type DraftSummary, listDrafts } from "../compose/api";
import { ComposeSlot, useComposeRoute } from "../compose/route";
import { formatListDate } from "../mailbox/format";
import { ListSkeleton } from "../mailbox/ListBody";
import "../mailbox/phone.css";

const SIDE_BY_SIDE = "(min-width: 1280px)";

type Load = { state: "loading" } | { state: "failed" } | { state: "ready"; drafts: DraftSummary[] };

/** The Drafts folder: unsent drafts, newest first; opening one continues it in compose. */
export function DraftsPage() {
  const { t, i18n } = useTranslation();
  const sideBySide = useMediaQuery(SIDE_BY_SIDE);
  const compact = useMediaQuery(NARROW);
  const compose = useComposeRoute();
  const [load, setLoad] = useState<Load>({ state: "loading" });

  const reload = useCallback(async () => {
    try {
      setLoad({ state: "ready", drafts: (await listDrafts()).drafts });
    } catch {
      setLoad({ state: "failed" });
    }
  }, []);
  // Compose saves or deletes the draft; the list follows when it closes.
  useEffect(() => {
    if (!compose.composeId) void reload();
  }, [compose.composeId, reload]);

  const composer = compose.composeId && (
    <ComposeSlot
      draftId={compose.composeId}
      source={compose.source}
      onClose={compose.close}
      isPanel={sideBySide}
    />
  );
  // As a page, compose draws its own frame with Close and Send in the title row.
  if (!sideBySide && composer) return composer;

  const listColumn = (
    <Layout
      height="fill"
      header={
        <LayoutHeader hasDivider padding={compact ? 3 : 4}>
          <Heading level={1}>{t("folder.drafts")}</Heading>
        </LayoutHeader>
      }
      content={
        <LayoutContent padding={0}>
          {load.state === "loading" && <ListSkeleton />}
          {load.state === "failed" && (
            <VStack padding={4} hAlign="stretch">
              <Banner
                status="error"
                title={t("mail.draftsFailed")}
                endContent={
                  <Button
                    label={t("mail.retry")}
                    variant="secondary"
                    size="sm"
                    onClick={() => void reload()}
                  />
                }
              />
            </VStack>
          )}
          {load.state === "ready" && load.drafts.length === 0 && (
            <Center height="100%" padding={6}>
              <EmptyState
                icon={<Icon icon={DocumentTextIcon} size="lg" color="secondary" />}
                title={t("mail.empty.drafts")}
              />
            </Center>
          )}
          {load.state === "ready" && load.drafts.length > 0 && (
            <List hasDividers edge="flush">
              {load.drafts.map((d) => (
                <ListItem
                  key={d.id}
                  itemKey={d.id}
                  data-draft-row={d.id}
                  isSelected={d.id === compose.composeId}
                  onClick={() => compose.open(undefined, d.id)}
                  label={d.subject || t("mail.noSubject")}
                  description={[
                    d.to.length > 0
                      ? t("mail.toLine", { to: d.to.join(", ") })
                      : t("mail.noRecipients"),
                    d.snippet,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  endContent={
                    <Text type="supporting" textWrap="nowrap" hasTabularNumbers>
                      {formatListDate(d.updatedAt, i18n.language)}
                    </Text>
                  }
                />
              ))}
            </List>
          )}
          {compact && <PhoneComposeFab onClick={() => compose.open()} />}
        </LayoutContent>
      }
    />
  );

  if (!sideBySide) return listColumn;

  return (
    <SplitPane
      list={listColumn}
      detailLabel={t("mail.composePanel")}
      detail={
        composer || (
          <Center height="100%" padding={6}>
            <EmptyState
              icon={<Icon icon={DocumentTextIcon} size="lg" color="secondary" />}
              title={t("mail.noDraftOpen")}
            />
          </Center>
        )
      }
    />
  );
}
