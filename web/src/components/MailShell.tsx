import { AppShell } from "@astryxdesign/core/AppShell";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { Icon } from "@astryxdesign/core/Icon";
import { VStack } from "@astryxdesign/core/Layout";
import { SideNav, SideNavItem, SideNavSection } from "@astryxdesign/core/SideNav";
import { TextInput } from "@astryxdesign/core/TextInput";
import { TopNav, TopNavHeading } from "@astryxdesign/core/TopNav";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";
import {
  ArrowLeftIcon,
  Cog6ToothIcon,
  MagnifyingGlassIcon,
  PencilSquareIcon,
} from "@heroicons/react/24/outline";
import { Outlet, useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { NARROW } from "../breakpoints";
import { MailboxProvider, useMailbox } from "../mailbox/MailboxContext";
import { useNetwork } from "../network";
import { PreferenceMenus } from "../preferences";
import { AppLogo } from "./AppLogo";
import { AtSymbolIcon, AtSymbolSolid, FOLDER_NAV, SETTINGS_NAV } from "./navItems";
import { SystemBanners } from "./SystemBanners";

export { SETTINGS_NAV };

/** An unread count for a navigation item; nothing when there is none. */
function Unread({
  count,
  emphasized = false,
}: {
  count: number | undefined;
  emphasized?: boolean;
}) {
  const { t } = useTranslation();
  if (!count) return null;
  return (
    <Badge
      variant={emphasized ? "blue" : "neutral"}
      label={
        <>
          {count > 999 ? "999+" : count}
          <VisuallyHidden>{t("mail.unread")}</VisuallyHidden>
        </>
      }
    />
  );
}

const SEARCH_WRAP = { width: "100%", maxWidth: 480 } as const;

/** The search field in the app bar; `/` focuses it (see useMailShortcuts). */
function SearchField() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const current = useRouterState({
    select: (s) => (s.location.pathname === "/search" ? String(s.location.search.q ?? "") : ""),
  });
  const [query, setQuery] = useState(current);
  useEffect(() => setQuery(current), [current]);
  const submit = () => {
    const q = query.trim();
    if (q) void navigate({ to: "/search", search: { q } });
  };
  return (
    <VStack style={SEARCH_WRAP}>
      <TextInput
        type="search"
        label={t("mail.search")}
        isLabelHidden
        placeholder={t("mail.searchPlaceholder")}
        startIcon={MagnifyingGlassIcon}
        value={query}
        onChange={setQuery}
        onEnter={submit}
        enterKeyHint="search"
        width="100%"
        htmlName="q"
      />
    </VStack>
  );
}

// On desktop Compose lives at the top of the sidebar (Gmail / Fastmail convention) so it is one
// click away from every folder without competing in the list header. On a phone Compose stays a
// floating button over the list, and language/theme sit at the end of the drawer.
function MailNav() {
  const { t } = useTranslation();
  const compact = useMediaQuery(NARROW);
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const search = useRouterState({
    select: (s) => s.location.search as Record<string, unknown>,
  }) as Record<string, unknown>;
  const { counts, addresses } = useMailbox();

  const openCompose = () => {
    const next: Record<string, string> = { compose: crypto.randomUUID() };
    for (const k of ["m", "q"]) if (typeof search[k] === "string") next[k] = search[k] as string;
    void navigate({ to: pathname as "/", search: next as never });
  };

  return (
    <SideNav
      topContent={
        !compact && (
          <Button
            label={t("mail.compose")}
            icon={<Icon icon={PencilSquareIcon} size="sm" />}
            variant="primary"
            elevation="low"
            width="100%"
            onClick={openCompose}
          />
        )
      }
      footer={
        <VStack gap={2} hAlign="stretch">
          <SideNavItem
            label={t("nav.settings")}
            icon={Cog6ToothIcon}
            isSelected={false}
            href="/settings"
          />
          {compact && <PreferenceMenus />}
        </VStack>
      }
    >
      <SideNavSection title={t("nav.mail")} isHeaderHidden>
        {FOLDER_NAV.map(({ folder, path, icon, activeIcon }) => {
          const selected = pathname === path;
          return (
            <SideNavItem
              key={folder}
              label={t(`folder.${folder}`)}
              icon={selected ? activeIcon : icon}
              isSelected={selected}
              href={path}
              endContent={
                folder === "drafts" ? null : (
                  <Unread count={counts?.folders[folder]} emphasized={folder === "inbox"} />
                )
              }
            />
          );
        })}
      </SideNavSection>
      {addresses.length > 0 && (
        <SideNavSection title={t("nav.receivingAddresses")}>
          {addresses.map((a) => {
            const selected = pathname === `/address/${a.id}`;
            return (
              <SideNavItem
                key={a.id}
                label={a.address}
                icon={selected ? AtSymbolSolid : AtSymbolIcon}
                isSelected={selected}
                href={`/address/${a.id}`}
                endContent={<Unread count={counts?.addresses[a.id]} />}
              />
            );
          })}
        </SideNavSection>
      )}
    </SideNav>
  );
}

/** The side navigation of every /settings page: a way back, then the settings in groups. */
function SettingsNav() {
  const { t } = useTranslation();
  const compact = useMediaQuery(NARROW);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  return (
    <SideNav footer={compact ? <PreferenceMenus /> : undefined}>
      <SideNavSection title={t("nav.backToMailbox")} isHeaderHidden>
        <SideNavItem label={t("nav.backToMailbox")} icon={ArrowLeftIcon} href="/" />
      </SideNavSection>
      {SETTINGS_NAV.map(({ title, items }) => (
        <SideNavSection key={title} title={t(title)}>
          {items.map(({ key, path, icon, activeIcon }) => {
            const selected = pathname === path || pathname.startsWith(`${path}/`);
            return (
              <SideNavItem
                key={key}
                label={t(`nav.${key}`)}
                icon={selected ? activeIcon : icon}
                isSelected={selected}
                href={path}
              />
            );
          })}
        </SideNavSection>
      ))}
    </SideNav>
  );
}

/**
 * The signed-in frame: elevated app shell with zero outer padding so the split mailbox sits
 * edge-to-edge on the workspace surface, while settings pages constrain their own readable frame.
 */
export function MailShell() {
  const { t } = useTranslation();
  const router = useRouter();
  const inSettings = useRouterState({ select: (s) => s.location.pathname.startsWith("/settings") });
  const { epoch } = useNetwork();
  const compact = useMediaQuery(NARROW);
  useEffect(() => {
    if (epoch > 0) void router.invalidate();
  }, [epoch, router]);
  return (
    <MailboxProvider key={epoch}>
      <AppShell
        banner={<SystemBanners />}
        variant="elevated"
        contentPadding={0}
        style={{ height: "100dvh", minHeight: 0 }}
        topNav={
          <TopNav
            label={t("nav.main")}
            heading={<TopNavHeading heading={t("app.name")} logo={<AppLogo size="md" />} />}
            centerContent={<SearchField />}
            endContent={compact ? null : <PreferenceMenus />}
          />
        }
        sideNav={inSettings ? <SettingsNav /> : <MailNav />}
      >
        <Outlet />
      </AppShell>
    </MailboxProvider>
  );
}
