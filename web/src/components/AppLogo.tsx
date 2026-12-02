/**
 * The app's mark, the same file as the favicon and the PWA icons (web/public/logo.svg). It
 * carries its own dark tile, so it reads on the light and the dark palette alike. Decorative:
 * the app name always stands next to it.
 */
export function AppLogo({ size }: { size: "md" | "lg" }) {
  return <img src="/logo.svg" alt="" className="app-logo" data-size={size} />;
}
