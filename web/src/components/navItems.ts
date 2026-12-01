import {
  ArchiveBoxIcon,
  ArrowUturnRightIcon,
  AtSymbolIcon,
  BellIcon,
  DocumentTextIcon,
  FunnelIcon,
  GlobeAltIcon,
  InboxIcon,
  KeyIcon,
  NoSymbolIcon,
  PaperAirplaneIcon,
  ShieldCheckIcon,
  ShieldExclamationIcon,
  StarIcon,
  TrashIcon,
} from "@heroicons/react/24/outline";
import {
  ArchiveBoxIcon as ArchiveBoxSolid,
  ArrowUturnRightIcon as ArrowUturnRightSolid,
  AtSymbolIcon as AtSymbolSolid,
  BellIcon as BellSolid,
  DocumentTextIcon as DocumentTextSolid,
  FunnelIcon as FunnelSolid,
  GlobeAltIcon as GlobeAltSolid,
  InboxIcon as InboxSolid,
  KeyIcon as KeySolid,
  NoSymbolIcon as NoSymbolSolid,
  PaperAirplaneIcon as PaperAirplaneSolid,
  ShieldCheckIcon as ShieldCheckSolid,
  ShieldExclamationIcon as ShieldExclamationSolid,
  StarIcon as StarSolid,
  TrashIcon as TrashSolid,
} from "@heroicons/react/24/solid";
import type { Folder } from "../mailbox/api";

export type NavIcon = typeof InboxIcon;

export const FOLDER_NAV: {
  folder: Folder | "drafts";
  path: string;
  icon: NavIcon;
  activeIcon: NavIcon;
}[] = [
  { folder: "inbox", path: "/", icon: InboxIcon, activeIcon: InboxSolid },
  { folder: "starred", path: "/starred", icon: StarIcon, activeIcon: StarSolid },
  { folder: "sent", path: "/sent", icon: PaperAirplaneIcon, activeIcon: PaperAirplaneSolid },
  { folder: "drafts", path: "/drafts", icon: DocumentTextIcon, activeIcon: DocumentTextSolid },
  { folder: "archive", path: "/archive", icon: ArchiveBoxIcon, activeIcon: ArchiveBoxSolid },
  {
    folder: "spam",
    path: "/spam",
    icon: ShieldExclamationIcon,
    activeIcon: ShieldExclamationSolid,
  },
  { folder: "trash", path: "/trash", icon: TrashIcon, activeIcon: TrashSolid },
];

export const SETTINGS_NAV: {
  title: string;
  items: { key: string; path: string; icon: NavIcon; activeIcon: NavIcon }[];
}[] = [
  {
    title: "nav.mail",
    items: [
      { key: "domains", path: "/settings/domains", icon: GlobeAltIcon, activeIcon: GlobeAltSolid },
      {
        key: "addresses",
        path: "/settings/addresses",
        icon: AtSymbolIcon,
        activeIcon: AtSymbolSolid,
      },
      {
        key: "forwarding",
        path: "/settings/forwarding",
        icon: ArrowUturnRightIcon,
        activeIcon: ArrowUturnRightSolid,
      },
      { key: "rules", path: "/settings/rules", icon: FunnelIcon, activeIcon: FunnelSolid },
      {
        key: "spamSenders",
        path: "/settings/spam-senders",
        icon: NoSymbolIcon,
        activeIcon: NoSymbolSolid,
      },
    ],
  },
  {
    title: "nav.notifications",
    items: [
      {
        key: "notifications",
        path: "/settings/notifications",
        icon: BellIcon,
        activeIcon: BellSolid,
      },
    ],
  },
  {
    title: "nav.account",
    items: [
      {
        key: "security",
        path: "/settings/security",
        icon: ShieldCheckIcon,
        activeIcon: ShieldCheckSolid,
      },
      { key: "apiKeys", path: "/settings/api-keys", icon: KeyIcon, activeIcon: KeySolid },
    ],
  },
];

export { AtSymbolIcon, AtSymbolSolid };
