import { defineTheme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";

// MelodyMail's custom theme: refined slate-cobalt palette with subtle surface layering between
// the navigation wash and elevated workspace canvas, crisp motion, and 44 px coarse touch targets.
// "mail" is the new-mail toast type (web/src/mailbox/notice.tsx, owner ruling 2026-11-16): a raised
// card on the page's own surface so it reads apart from inverted status toasts.
export const melodyTheme = defineTheme({
  name: "melody",
  extends: neutralTheme,
  radius: { base: 4, multiplier: 1.25 },
  motion: { character: "crisp" },
  tokens: {
    "--color-background-body": ["#f2f4f8", "#12151c"],
    "--color-background-surface": ["#ffffff", "#181c25"],
    "--color-background-card": ["#ffffff", "#1e232f"],
    "--color-background-popover": ["#ffffff", "#232937"],
    "--color-background-muted": ["#ebeff6", "#232936"],
    "--color-accent": ["#2456d4", "#2b63e2"],
    "--color-on-accent": ["#ffffff", "#ffffff"],
    "--color-accent-muted": ["#e5edfd", "#213254"],
    "--color-text-accent": ["#1e4bc2", "#80acff"],
    "--color-icon-accent": ["#2456d4", "#70a2ff"],
    "--color-text-primary": ["#121826", "#edf1f8"],
    "--color-text-secondary": ["#4f5b70", "#9aa6bc"],
    "--color-text-disabled": ["#8c96a8", "#5f6a7f"],
    "--color-icon-primary": ["#1e293b", "#e3e8f2"],
    "--color-icon-secondary": ["#5c677d", "#8e9bb2"],
    "--color-icon-disabled": ["#94a0b4", "#59647a"],
    "--color-icon-yellow": ["#c47408", "#f3b72f"],
    "--color-border": ["rgba(18, 24, 38, 0.09)", "rgba(226, 234, 248, 0.10)"],
    "--color-border-emphasized": ["#768399", "#6d7890"],
    "--focus-outline-color": ["#2456d4", "#70a2ff"],
    "--color-overlay-hover": ["rgba(18, 24, 38, 0.045)", "rgba(237, 241, 248, 0.06)"],
    "--color-overlay-pressed": ["rgba(18, 24, 38, 0.085)", "rgba(237, 241, 248, 0.11)"],
    "--color-neutral": ["rgba(18, 24, 38, 0.07)", "rgba(237, 241, 248, 0.12)"],
    "--color-skeleton": ["#e5e9f2", "#2a3140"],
    "--color-shadow": ["rgba(15, 23, 42, 0.09)", "rgba(0, 0, 0, 0.45)"],
  },
  components: {
    banner: { base: { userSelect: "text", WebkitUserSelect: "text" } },
    code: { base: { userSelect: "text", WebkitUserSelect: "text" } },
    "text-input": { base: { userSelect: "text", WebkitUserSelect: "text" } },
    tokenizer: { base: { userSelect: "text", WebkitUserSelect: "text" } },
    "text-area": { base: { userSelect: "text", WebkitUserSelect: "text" } },
    "side-nav-item": {
      selected: {
        backgroundColor: "var(--color-accent-muted)",
        color: "var(--color-text-accent)",
      },
    },
    toast: {
      "type:mail": {
        backgroundColor: "var(--color-background-card)",
        color: "var(--color-text-primary)",
        borderWidth: "var(--border-width)",
        borderStyle: "solid",
        borderColor: "var(--color-border-emphasized)",
        boxShadow: "var(--shadow-high)",
      },
    },
  },
  // Touch targets (REQUIREMENTS.md, "Touch target, coarse pointer"): where the primary pointer
  // is a finger, every control size is at least 44 CSS px tall; icon buttons are square.
  adaptations: {
    rules: [
      {
        when: { pointer: "coarse" },
        value: {
          tokens: {
            "--size-element-sm": "44px",
            "--size-element-md": "44px",
            "--size-element-lg": "44px",
          },
        },
      },
    ],
  },
});
