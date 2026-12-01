import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { Layout, LayoutPanel } from "@astryxdesign/core/Layout";
import { ResizeHandle, useResizable } from "@astryxdesign/core/Resizable";
import { PencilSquareIcon } from "@heroicons/react/24/outline";
import { type ReactNode, useRef } from "react";
import { useTranslation } from "react-i18next";

/**
 * Side-by-side list and reading/compose pane used by MailboxPage and DraftsPage at laptop width
 * and wider. Persists the user's chosen split ratio across sessions.
 */
export function SplitPane({
  list,
  detail,
  detailLabel,
}: {
  list: ReactNode;
  detail: ReactNode;
  detailLabel: string;
}) {
  const splitRef = useRef<HTMLDivElement>(null);
  const pane = useResizable({
    direction: "horizontal",
    containerRef: splitRef,
    defaultSize: "58%",
    minSize: 380,
    maxSize: "72%",
    autoSaveId: "melodymail.readerWidth",
  });
  return (
    <Layout
      ref={splitRef}
      height="fill"
      content={list}
      end={
        <>
          <ResizeHandle
            direction="horizontal"
            isReversed
            hasDivider
            isAlwaysVisible={false}
            pillPlacement="end"
            resizable={pane.props}
            label={detailLabel}
          />
          <LayoutPanel
            resizable={pane.props}
            hasDivider={false}
            padding={0}
            isScrollable={false}
            role="complementary"
            label={detailLabel}
          >
            {detail}
          </LayoutPanel>
        </>
      }
    />
  );
}

/** Floating Compose pill at the bottom end of phone lists, with spacer so the last row clears it. */
export function PhoneComposeFab({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation();
  return (
    <>
      <div className="mail-compose-gap" />
      <div className="mail-compose-fab">
        <Button
          label={t("mail.compose")}
          icon={<Icon icon={PencilSquareIcon} size="sm" />}
          variant="primary"
          size="lg"
          elevation="high"
          onClick={onClick}
        />
      </div>
    </>
  );
}
