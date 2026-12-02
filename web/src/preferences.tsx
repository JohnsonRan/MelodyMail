import i18next from "i18next";
import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from "react";
import { type AstryxMessages, type Locale, saveLocale, withAstryxMessages } from "./i18n";
import { type Mode, readMode, saveMode } from "./mode";

type Preferences = {
  locale: Locale;
  mode: Mode;
  astryxMessages: AstryxMessages;
  setLocale: (locale: Locale) => void;
  setMode: (mode: Mode) => void;
};

const PreferencesContext = createContext<Preferences | null>(null);

export function PreferencesProvider({
  initialLocale,
  initialMessages,
  children,
}: {
  initialLocale: Locale;
  initialMessages: AstryxMessages;
  children: (prefs: Preferences) => ReactNode;
}) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);
  const [mode, setModeState] = useState<Mode>(readMode);
  const [astryxMessages, setAstryxMessages] = useState(initialMessages);

  const setLocale = useCallback(
    (next: Locale) => {
      saveLocale(next);
      void Promise.all([
        withAstryxMessages(astryxMessages, next),
        i18next.changeLanguage(next),
      ]).then(([messages]) => {
        setAstryxMessages(messages);
        setLocaleState(next);
      });
    },
    [astryxMessages],
  );

  const setMode = useCallback((next: Mode) => {
    setModeState(next);
    saveMode(next);
  }, []);

  const prefs = useMemo<Preferences>(
    () => ({ locale, mode, astryxMessages, setLocale, setMode }),
    [locale, mode, astryxMessages, setLocale, setMode],
  );

  return <PreferencesContext.Provider value={prefs}>{children(prefs)}</PreferencesContext.Provider>;
}

export function usePreferences(): Preferences {
  const prefs = useContext(PreferencesContext);
  if (!prefs) throw new Error("usePreferences outside PreferencesProvider");
  return prefs;
}
