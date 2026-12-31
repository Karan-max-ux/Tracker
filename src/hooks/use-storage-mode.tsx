"use client";

import { createContext, useContext } from "react";

export type StorageMode = "local" | "database";

const StorageModeContext = createContext<StorageMode>("local");

export function StorageModeProvider({
  mode,
  children,
}: {
  mode: StorageMode;
  children: React.ReactNode;
}) {
  return (
    <StorageModeContext.Provider value={mode}>
      {children}
    </StorageModeContext.Provider>
  );
}

export function useStorageMode(): StorageMode {
  return useContext(StorageModeContext);
}
