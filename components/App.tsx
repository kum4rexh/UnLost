"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DEMO_ACCOUNTS, INSTITUTE_EMAIL, type Note } from "../lib/campus";
import { TestBar, exitTest } from "./TestMode";
import { api, messageOf, testActor, useLoad } from "../lib/client";
import { DEFAULT_PUBLIC_CONFIG, getSiteTheme, type PublicAppConfig } from "../lib/config-shared";
import { firebaseConfig, firebaseReady } from "../lib/firebase-config";
import { Ctx, type AppState, type Session } from "./app-context";
import { Dialog } from "./Dialog";
import { Icon } from "./Icons";
import { MaintenanceScreen } from "./MaintenanceScreen";

export function AppProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname() || "/";
  const [session, setSession] = useState<Session>({ email: "", team: false, demo: false, student: null });
  const [config, setConfig] = useState<PublicAppConfig>(DEFAULT_PUBLIC_CONFIG);
  const [ready, setReady] = useState(false);
  const [notes, setNotes] = useState<Note[]>([]);
  const [signIn, setSignIn] = useState(false);
  const [message, setMessage] = useState("");
  const after = useRef<(() => void) | null>(null);
  const waitingAuth = useRef(false);
  const seen = useRef<Set<string> | null>(null);
  const cursor = useRef<number>(0);
  const unreadRef = useRef<number>(0);

  useEffect(() => {
    unreadRef.current = notes.filter((n) => !n.read).length;
  }, [notes]);

  const reloadConfig = useCallback(async (broadcast = false) => {
    const next = await api<PublicAppConfig>("/api/config").catch(() => null);
    if (next) setConfig(next);
    if (broadcast && typeof BroadcastChannel !== "undefined") {
      try {
        const ch = new BroadcastChannel("unlost-config");
        ch.postMessage({ type: "reload", at: Date.now() });
        ch.close();
      } catch {
        // ignore
      }
    }
  }, []);

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const ch = new BroadcastChannel("unlost-config");
    ch.onmessage = () => { void reloadConfig(false); };
    return () => ch.close();
  }, [reloadConfig]);

  const loadSession = useCallback(async () => {
    let resolvedEmail = "";
    try {
      const [s, c] = await Promise.all([
        api<Session>("/api/auth"),
        api<PublicAppConfig>("/api/config").catch(() => null),
      ]);
      resolvedEmail = s.email;
      setSession(s);
      if (c) setConfig(c);
    } catch (error) {
      if (!testActor()) throw error;
      setMessage("Test session unavailable. Exit test mode and sign in as admin.");
    } finally {
      setReady(true);
      if (waitingAuth.current) {
        waitingAuth.current = false;
        const pending = after.current;
        if (resolvedEmail) {
          after.current = null;
          pending?.();
        } else if (pending) {
          setSignIn(true);
        }
      }
    }
  }, []);

  const toast = useCallback((text: string) => setMessage(text), []);

  const announce = useCallback((fresh: Note[]) => {
    if (!fresh.length) return;
    setMessage(fresh[0].title);
    if (!testActor() && "Notification" in window && Notification.permission === "granted" && document.hidden) {
      try {
        new Notification(fresh[0].title, { body: fresh[0].body, icon: "/favicon.svg" });
      } catch {
        // Android Chrome only allows these from a service worker; the in-app alert still shows
      }
    }
  }, []);

  const reloadNotes = useCallback(async (incremental = false) => {
    // Use lightweight ?since= cursor on background polls once we have an initial snapshot
    if (incremental && seen.current && cursor.current > 0) {
      const delta = await api<{ notes: Note[]; unread: number; serverTime: number }>(`/api/inbox?since=${cursor.current}`).catch(() => null);
      if (!delta) return;
      if (delta.notes.length > 0) {
        const known = seen.current;
        const fresh = delta.notes.filter((n) => !n.read && !known.has(n.id));
        for (const n of delta.notes) known.add(n.id);
        cursor.current = Math.max(cursor.current, ...delta.notes.map((n) => n.created));
        setNotes((prev) => {
          const map = new Map(prev.map((p) => [p.id, p]));
          for (const n of delta.notes) map.set(n.id, n);
          return [...map.values()].sort((a, b) => b.created - a.created).slice(0, 40);
        });
        announce(fresh);
        return;
      }
      // If unread count changed elsewhere (e.g. marked read in another tab), fall through to full sync
      if (delta.unread === unreadRef.current) return;
    }

    const list = await api<Note[]>("/api/inbox").catch(() => null);
    if (!list) return;
    const known = seen.current;
    const fresh = known ? list.filter((n) => !n.read && !known.has(n.id)) : [];
    seen.current = new Set(list.map((n) => n.id));
    cursor.current = list.length ? Math.max(...list.map((n) => n.created)) : 1;
    setNotes((prev) => prev.length === list.length &&
      prev.every((note, i) => note.id === list[i].id && note.read === list[i].read) ? prev : list);
    announce(fresh);
  }, [announce]);

  useEffect(() => {
    const restore = (e: PageTransitionEvent) => { if (e.persisted && (sessionStorage.getItem("unlost-test") || "") !== testActor()) window.location.reload(); };
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);
  useLoad(loadSession);

  // Complete a redirect-based Google sign-in if the browser returned from one.
  useEffect(() => {
    if (!firebaseReady || !ready || session.email) return;
    if (!readOAuthPending()) return;
    let cancelled = false;
    void (async () => {
      try {
        const g = await loadGoogle();
        const idToken = await g.finishRedirect();
        clearOAuthPending();
        if (!idToken || cancelled) return;
        await api("/api/auth", "POST", { idToken });
        seen.current = null;
        cursor.current = 0;
        await loadSession();
        if (!cancelled) toast("Signed in");
      } catch (e) {
        clearOAuthPending();
        if (!cancelled) {
          const code = (e as { code?: string }).code ?? "";
          toast(formatAuthError(code, e));
        }
      }
    })();
    return () => { cancelled = true; };
  }, [ready, session.email, loadSession, toast]);

  // Preload Firebase Auth eagerly on /admin so popup opens inside the click gesture.
  useEffect(() => {
    if (firebaseReady && ready && !session.email && pathname.startsWith("/admin")) {
      void loadGoogle().catch(() => null);
    }
  }, [ready, session.email, pathname]);

  useEffect(() => {
    const root = document.documentElement;
    if (pathname.startsWith("/admin")) {
      root.removeAttribute("data-theme");
      for (const k of ["--ink", "--night", "--deep", "--petrol", "--hero-mid", "--bone", "--mute", "--hot", "--hot-hi", "--hot-text", "--glow-hot", "--glow-soft", "--hot-soft", "--hot-border"]) {
        root.style.removeProperty(k);
      }
      return;
    }
    const t = getSiteTheme(config.settings.theme);
    const accent = /^#[0-9a-f]{6}$/i.test(config.settings.accentOverride ?? "") ? config.settings.accentOverride : "";
    root.setAttribute("data-theme", t.id);
    root.style.setProperty("--ink", t.ink);
    root.style.setProperty("--night", t.night);
    root.style.setProperty("--deep", t.deep);
    root.style.setProperty("--petrol", t.mid);
    root.style.setProperty("--hero-mid", t.mid);
    root.style.setProperty("--bone", t.bone);
    root.style.setProperty("--mute", t.mute);
    root.style.setProperty("--hot", accent || t.hot);
    root.style.setProperty("--hot-hi", accent ? `color-mix(in srgb, ${accent} 80%, white)` : t.hotHi);
    root.style.setProperty("--hot-text", t.hotText);
    root.style.setProperty("--glow-hot", accent ? `color-mix(in srgb, ${accent} 32%, transparent)` : t.glowHot);
    root.style.setProperty("--glow-soft", t.glowSoft);
    root.style.setProperty("--hot-soft", accent ? `color-mix(in srgb, ${accent} 14%, transparent)` : t.hotSoft);
    root.style.setProperty("--hot-border", accent ? `color-mix(in srgb, ${accent} 40%, transparent)` : t.hotBorder);
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (meta) meta.content = t.ink;
  }, [config.settings.theme, config.settings.accentOverride, pathname]);

  useEffect(() => {
    if (!session.email) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    const schedule = (delayMs?: number) => {
      if (stopped) return;
      if (timer) clearTimeout(timer);
      const base = document.hidden ? 60_000 : 12_000;
      const jitter = Math.round((Math.random() - 0.5) * (document.hidden ? 10_000 : 4_000));
      timer = setTimeout(async () => {
        await reloadNotes(true);
        schedule();
      }, delayMs ?? Math.max(4_000, base + jitter));
    };

    const onWake = () => {
      if (!document.hidden) {
        void reloadNotes(true);
        schedule();
      }
    };

    schedule(0);
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("focus", onWake);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("focus", onWake);
    };
  }, [session.email, reloadNotes]);

  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(""), 5000);
    return () => clearTimeout(t);
  }, [message]);

  const value = useMemo<AppState>(() => ({
    ...session,
    ready,
    config,
    notes,
    unread: notes.filter((n) => !n.read).length,
    withUser: (then) => {
      if (session.email) return then();
      after.current = then;
      if (!ready) {
        waitingAuth.current = true;
        return;
      }
      setSignIn(true);
    },
    signOut: async () => {
      if (testActor()) return exitTest();
      // Remove this browser's push subscription so shared laptops never leak alerts to the next student
      try {
        if ("serviceWorker" in navigator) {
          const reg = await navigator.serviceWorker.getRegistration("/sw.js");
          const sub = await reg?.pushManager?.getSubscription();
          if (sub) {
            await api("/api/push", "DELETE", { endpoint: sub.endpoint }).catch(() => null);
            await sub.unsubscribe().catch(() => false);
          }
        }
      } catch {
        // Never block sign-out if push cleanup fails
      }
      await api("/api/auth", "POST", { action: "signout" });
      seen.current = null;
      cursor.current = 0;
      setNotes([]);
      await loadSession();
    },
    reloadNotes,
    reloadConfig,
    toast,
  }), [session, ready, config, notes, loadSession, reloadNotes, reloadConfig, toast]);

  const bypassMaintenance = pathname.startsWith("/admin") || pathname.startsWith("/privacy");
  const showMaintenance = config.settings.maintenanceMode && !bypassMaintenance;

  const recheckMaintenance = useCallback(async () => {
    const next = await api<PublicAppConfig>("/api/config").catch(() => null);
    if (next) {
      setConfig(next);
      return next.settings.maintenanceMode;
    }
    return true;
  }, []);

  return (
    <Ctx.Provider value={value}>
      <TestBar />
      {showMaintenance ? (
        <MaintenanceScreen
          siteName={config.settings.siteName}
          message={config.settings.maintenanceMessage}
          onRecheck={recheckMaintenance}
        />
      ) : children}
      {signIn && (
        <SignIn
          demo={session.demo}
          onClose={() => { setSignIn(false); after.current = null; }}
          onDone={async () => {
            seen.current = null;
            cursor.current = 0;
            await loadSession();
            setSignIn(false);
            after.current?.();
            after.current = null;
          }}
        />
      )}
      <div className={`toast ${message ? "on" : ""}`} role="status" popover="manual" ref={(el) => {
        // A popover sits above open dialogs
        if (!el || typeof el.showPopover !== "function") return;
        const open = el.matches(":popover-open");
        if (message && !open) el.showPopover();
        if (!message && open) el.hidePopover();
      }}>{message}</div>
    </Ctx.Provider>
  );
}

const OAUTH_PENDING_KEY = "unlost_oauth_pending";

function setOAuthPending() {
  try {
    sessionStorage.setItem(OAUTH_PENDING_KEY, "1");
    localStorage.setItem(OAUTH_PENDING_KEY, String(Date.now()));
  } catch {
    // ignore storage errors
  }
}

function readOAuthPending(): boolean {
  try {
    if (sessionStorage.getItem(OAUTH_PENDING_KEY) === "1") return true;
    const ts = Number(localStorage.getItem(OAUTH_PENDING_KEY) ?? "0");
    return ts > 0 && Date.now() - ts < 10 * 60_000;
  } catch {
    return false;
  }
}

function clearOAuthPending() {
  try {
    sessionStorage.removeItem(OAUTH_PENDING_KEY);
    localStorage.removeItem(OAUTH_PENDING_KEY);
  } catch {
    // ignore storage errors
  }
}

type Google = {
  signInPopup: () => Promise<string>;
  signInRedirect: () => Promise<void>;
  finishRedirect: () => Promise<string | null>;
};

let googleSingleton: Promise<Google> | null = null;

/** Opens Google's account chooser and returns a token the server can check. Nothing stays signed in to Firebase. */
function loadGoogle(): Promise<Google> {
  if (googleSingleton) return googleSingleton;
  googleSingleton = (async () => {
    const [{ initializeApp, getApps }, F] = await Promise.all([import("firebase/app"), import("firebase/auth")]);
    const app = getApps()[0] ?? initializeApp(firebaseConfig);
    const auth = F.getAuth(app);
    // Keep persistent browser storage during OAuth so mobile browsers don't lose initial state;
    // we still sign out of Firebase immediately after reading the ID token.
    await F.setPersistence(auth, F.browserLocalPersistence)
      .catch(() => F.setPersistence(auth, F.browserSessionPersistence))
      .catch(() => F.setPersistence(auth, F.inMemoryPersistence));

    const provider = new F.GoogleAuthProvider();
    provider.setCustomParameters({ hd: "iiitm.ac.in", prompt: "select_account" });

    const exchangeUser = async (user: { email: string | null; getIdToken: () => Promise<string>; delete: () => Promise<void> }) => {
      const token = await user.getIdToken();
      // Someone outside the institute shouldn't leave an account behind in the Firebase project
      if (!INSTITUTE_EMAIL.test((user.email ?? "").toLowerCase())) await user.delete().catch(() => F.signOut(auth));
      else await F.signOut(auth);
      return token;
    };

    return {
      signInPopup: async () => {
        const { user } = await F.signInWithPopup(auth, provider, F.browserPopupRedirectResolver);
        return exchangeUser(user);
      },
      signInRedirect: async () => {
        setOAuthPending();
        await F.signInWithRedirect(auth, provider, F.browserPopupRedirectResolver);
      },
      finishRedirect: async () => {
        const res = await F.getRedirectResult(auth, F.browserPopupRedirectResolver);
        if (!res?.user) return null;
        return exchangeUser(res.user);
      },
    };
  })().catch((err) => {
    googleSingleton = null;
    throw err;
  });
  return googleSingleton;
}

const POPUP: Record<string, string> = {
  "auth/popup-blocked": "Your browser blocked the Google pop-up. Allow pop-ups or use redirect sign-in below.",
  "auth/popup-closed-by-user": "The Google window was closed before you finished.",
  "auth/cancelled-popup-request": "The Google window was closed or replaced. Try again or use redirect sign-in below.",
  "auth/redirect-cancelled-by-user": "Google sign-in was cancelled before finishing.",
  "auth/unauthorized-domain": "This address isn’t on the Firebase project’s authorised domains list yet.",
  "auth/network-request-failed": "Can’t reach Google. Check your connection and try again.",
  "auth/web-storage-unsupported": "This browser is blocking site storage needed for sign-in. Open in Chrome or Safari and try again.",
  "auth/operation-not-allowed": "Google sign-in is disabled in Firebase Console. Contact an admin.",
  "auth/internal-error": "Google sign-in hit a temporary browser error. Try again or use redirect sign-in below.",
  "auth/missing-initial-state": "Your browser cleared the sign-in session mid-way. Open this page in Chrome/Safari (not an in-app browser) and try again.",
};

const REDIRECT_HINT_CODES = new Set([
  "auth/popup-blocked",
  "auth/popup-closed-by-user",
  "auth/cancelled-popup-request",
  "auth/internal-error",
  "auth/missing-initial-state",
  "auth/web-storage-unsupported",
]);

function formatAuthError(code: string, err: unknown): string {
  if (code && POPUP[code]) return POPUP[code];
  if (code) return `Google sign-in didn’t work (${code}). Try again.`;
  return messageOf(err);
}

function SignIn({ demo, onClose, onDone }: { demo: boolean; onClose: () => void; onDone: () => Promise<void> }) {
  const [error, setError] = useState("");
  const [offerRedirect, setOfferRedirect] = useState(false);
  const [busy, setBusy] = useState(false);
  const [google, setGoogle] = useState<Google | null>(null);
  const [prepError, setPrepError] = useState("");

  // Resolve Firebase Auth before enabling click so signInWithPopup runs synchronously inside the user gesture.
  useEffect(() => {
    if (!firebaseReady) return;
    let cancelled = false;
    loadGoogle()
      .then((g) => { if (!cancelled) { setGoogle(g); setPrepError(""); } })
      .catch((e) => {
        if (!cancelled) setPrepError(formatAuthError((e as { code?: string }).code ?? "", e));
      });
    return () => { cancelled = true; };
  }, []);

  const run = async (body: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    setOfferRedirect(false);
    try {
      await api("/api/auth", "POST", await body());
      await onDone();
    } catch (e) {
      const code = (e as { code?: string }).code ?? "";
      setError(formatAuthError(code, e));
      if (REDIRECT_HINT_CODES.has(code) || /initial state|sessionStorage/i.test(messageOf(e))) {
        setOfferRedirect(true);
      }
      setBusy(false);
    }
  };

  const startPopup = () => {
    if (!google) return;
    // Call signInPopup synchronously inside the click handler so mobile browsers keep the user gesture.
    const tokenPromise = google.signInPopup();
    void run(async () => ({ idToken: await tokenPromise }));
  };

  const startRedirect = async () => {
    setBusy(true);
    setError("");
    try {
      const g = google ?? (await loadGoogle());
      await g.signInRedirect();
    } catch (e) {
      clearOAuthPending();
      setError(formatAuthError((e as { code?: string }).code ?? "", e));
      setBusy(false);
    }
  };

  return (
    <Dialog title="Sign in" onClose={onClose}>
      <h2 className="sheet-title">Sign in</h2>
      <p className="lead">Use your institute Google account. Only addresses ending in @iiitm.ac.in can get in.</p>
      <button className="pill light google" disabled={busy || !firebaseReady || (!google && !prepError)}
        onClick={() => {
          if (google) startPopup();
          else {
            setPrepError("");
            loadGoogle().then((g) => { setGoogle(g); }).catch((e) => setPrepError(formatAuthError((e as { code?: string }).code ?? "", e)));
          }
        }}>
        <svg viewBox="0 0 48 48" aria-hidden="true">
          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
          <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
        </svg>
        {busy ? "Signing in…" : firebaseReady && !google && !prepError ? "Preparing…" : "Continue with Google"}
      </button>
      {!firebaseReady && <p className="hint">Google sign-in isn’t connected to this site yet.</p>}
      {(error || prepError) && <p className="error" role="alert">{error || prepError}</p>}
      {offerRedirect && firebaseReady && (
        <button type="button" className="pill ghost small" disabled={busy} onClick={() => void startRedirect()}>
          Try redirect sign-in instead
        </button>
      )}
      {demo && (
        <div className="demo">
          <p>Test accounts, on this computer only</p>
          <div>
            {DEMO_ACCOUNTS.map((d) => (
              <button key={d.email} type="button" className="chip" disabled={busy} onClick={() => void run(async () => ({ demo: d.email }))}>{d.name}</button>
            ))}
          </div>
        </div>
      )}
      <p className="fine"><Icon name="lock" /> Your name, branch, roll number and year show on your desk. Other students don’t see them. A finder does, only if you claim something they found.</p>
    </Dialog>
  );
}
