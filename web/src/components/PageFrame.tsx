import { useMediaQuery } from "@astryxdesign/core/hooks";
import { HStack, Layout, LayoutContent, LayoutHeader, VStack } from "@astryxdesign/core/Layout";
import { Heading } from "@astryxdesign/core/Text";
import type { ReactNode } from "react";
import { NARROW } from "../breakpoints";

/**
 * The shared page frame for settings and single-pane pages: one page title, actions at the end of
 * the title row, and content constrained to a readable 960 px frame on wide monitors.
 */
export function PageFrame({
  title,
  actions,
  children,
}: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const compact = useMediaQuery(NARROW);
  const pad = compact ? 4 : 6;
  return (
    <Layout
      height="fill"
      contentWidth={960}
      header={
        <LayoutHeader hasDivider padding={pad}>
          <HStack hAlign="between" vAlign="center" gap={4} wrap="wrap">
            <Heading level={1}>{title}</Heading>
            {actions && <HStack gap={2}>{actions}</HStack>}
          </HStack>
        </LayoutHeader>
      }
      content={
        <LayoutContent padding={pad}>
          <VStack gap={5} hAlign="stretch">
            {children}
          </VStack>
        </LayoutContent>
      }
    />
  );
}
