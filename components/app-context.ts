"use client";

import { createContext, useContext } from "react";
import type { Note } from "../lib/campus";
import type { PublicAppConfig } from "../lib/config-shared";
import type { Student } from "../lib/student";

export interface Session { email: string; team: boolean; demo: boolean; student: Student | null }

export interface AppState extends Session {
  ready: boolean;
  config: PublicAppConfig;
  notes: Note[];
  unread: number;
  /** Runs the action now, or right after signing in. */
  withUser: (then: () => void) => void;
  signOut: () => Promise<void>;
  reloadNotes: () => Promise<void>;
  reloadConfig: (broadcast?: boolean) => Promise<void>;
  toast: (text: string) => void;
}

/** Kept in its own file so live edits elsewhere never create a second copy of the context. */
export const Ctx = createContext<AppState | null>(null);

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp needs AppProvider");
  return v;
}
