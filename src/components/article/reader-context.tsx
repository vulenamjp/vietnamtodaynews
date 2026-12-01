"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";

export type FontSize = "md" | "lg";

type ReaderState = {
  saved: boolean;
  toggleSaved: () => void;
  fontSize: FontSize;
  setFontSize: (size: FontSize) => void;
};

const ReaderContext = createContext<ReaderState | null>(null);

/**
 * Per-article reading state shared by the desktop action bar, the mobile
 * top bar and the body text, so save and font size stay in sync.
 */
export function ReaderProvider({ children }: { children: React.ReactNode }) {
  const [saved, setSaved] = useState(false);
  const [fontSize, setFontSize] = useState<FontSize>("md");

  const toggleSaved = useCallback(() => setSaved((value) => !value), []);

  const value = useMemo(
    () => ({ saved, toggleSaved, fontSize, setFontSize }),
    [saved, toggleSaved, fontSize]
  );

  return <ReaderContext.Provider value={value}>{children}</ReaderContext.Provider>;
}

export function useReader(): ReaderState {
  const context = useContext(ReaderContext);
  if (!context) {
    throw new Error("useReader must be used inside <ReaderProvider>");
  }
  return context;
}
