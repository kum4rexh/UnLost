"use client";

import { useEffect } from "react";

/** Loads data after mount, and again whenever the loader or the key changes. */
export function useLoad(load: () => unknown, key?: unknown) {
  useEffect(() => {
    const t = setTimeout(load);
    return () => clearTimeout(t);
  }, [load, key]);
}

let currentActor: string | undefined;
export function testActor() {
  if (typeof window === "undefined") return "";
  // Always use the real admin session on /admin instead of any lingering Test Mode actor.
  if (window.location.pathname.startsWith("/admin")) return "";
  if (currentActor !== undefined) return currentActor;
  try { currentActor = sessionStorage.getItem("unlost-test") || ""; } catch { currentActor = ""; }
  return currentActor;
}

export function apiPath(url: string) {
  const actor = testActor();
  if (!actor || !url.startsWith("/api/")) return url;
  const parsed = new URL(url, location.origin);
  parsed.searchParams.set("resource", parsed.pathname.slice(5));
  parsed.searchParams.set("actor", actor);
  return "/api/admin/sandbox?" + parsed.searchParams;
}

const RETRYABLE_STATUSES = new Set([502, 503, 504]);

/** JSON request with timeout and one safe retry for transient GET failures. */
export async function api<T = { ok: true; message?: string }>(url: string, method = "GET", body?: unknown, timeoutMs = 20_000): Promise<T> {
  const isGet = method.toUpperCase() === "GET";
  const maxAttempts = isGet ? 2 : 1;
  const target = apiPath(url);

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res: Response;
    try {
      res = await fetch(target, {
        method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
    } catch (e) {
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 450));
        continue;
      }
      if (e instanceof DOMException && e.name === "AbortError") {
        throw new Error("Request timed out. Check your connection and try again.");
      }
      throw new Error("Can’t reach UnLost. Check your connection and try again.");
    } finally {
      clearTimeout(timer);
    }

    if (res.status === 204) return undefined as T;
    if (isGet && attempt < maxAttempts && RETRYABLE_STATUSES.has(res.status)) {
      await new Promise((r) => setTimeout(r, 450));
      continue;
    }

    const data = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok) throw new Error(data.error || "Something went wrong. Try again.");
    return data;
  }

  throw new Error("Something went wrong. Try again.");
}

export const messageOf = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again.");

export function ago(ms: number) {
  const min = Math.round((Date.now() - ms) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  if (min < 1440) return `${Math.round(min / 60)} h ago`;
  return new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

/** Re-encodes a picture as a small JPEG, which also strips its location data. */
export async function toCanvas(file: Blob, max = 720): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("That file isn’t a photo we can open. Try a JPG or PNG.");
  });
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}

/* ---------- CLIP, running on this device ---------- */
/* eslint-disable @typescript-eslint/no-explicit-any -- loaded from a pinned CDN build, so it has no local types */
const RUNTIME = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.5/dist/transformers.min.js";
const MODEL = "Xenova/mobileclip_s0";
// Keep both encoders and their preprocessing files on the same immutable revision.
const revision = "757d59c9c6870a76a4b0306f05f5061bca15c39f";

// The model host returns 404 for requests with a workers.dev referrer.
// Limit the referrer policy to these pinned public assets. Cache storage is optional.
const modelCache = {
  async match(url: string) {
    if (!url.startsWith(`https://huggingface.co/${MODEL}/resolve/${revision}/`)) return;
    const cache = await globalThis.caches?.open("unlost-mobileclip").catch(() => undefined);
    const hit = await cache?.match(url).catch(() => undefined);
    if (hit) return hit;
    const response = await fetch(url, { referrerPolicy: "no-referrer", credentials: "omit" });
    if (response.status !== 200) return;
    if (cache) void this.put(url, response.clone()).catch(() => undefined);
    return response;
  },
  async put(url: string, response: Response) {
    const cache = await globalThis.caches?.open("unlost-mobileclip");
    await cache?.put(url, response);
  },
};

async function loadClip() {
  const runtime: any = await import(/* @vite-ignore */ /* webpackIgnore: true */ RUNTIME);
  runtime.env.allowLocalModels = false;
  runtime.env.useCustomCache = true;
  runtime.env.customCache = modelCache;
  return runtime;
}

let words: Promise<(text: string) => Promise<string>> | null = null;
let sight: Promise<(photo: string) => Promise<string>> | null = null;

function pack(vec: Float32Array): string {
  if (vec.length !== 512) throw new Error("Unexpected matching model output size.");
  let top = 0;
  for (const x of vec) top = Math.max(top, Math.abs(x));
  if (!Number.isFinite(top) || !top) throw new Error("Invalid matching model output.");
  const ints = Int8Array.from(vec, (x) => Math.round((x / top) * 127));
  return btoa(String.fromCharCode(...new Uint8Array(ints.buffer)));
}

/** CLIP embedding of a description. The first call downloads about 43 MB, then it's cached. */
export async function embedText(text: string): Promise<string> {
  words ??= (async () => {
    const T = await loadClip();
    const [tokenizer, model] = await Promise.all([
      T.AutoTokenizer.from_pretrained(MODEL, { revision }),
      T.CLIPTextModelWithProjection.from_pretrained(MODEL, { revision, dtype: "q8" }),
    ]);
    return async (s: string) => {
      const out = await model(tokenizer([`a photo of ${s}`], { padding: "max_length", truncation: true }));
      return pack(out.text_embeds.data);
    };
  })();
  try {
    return await (await words)(text);
  } catch (e) {
    words = null;
    throw e;
  }
}

/** CLIP embedding of a photo. The first call downloads about 46 MB, then it's cached. */
export async function embedPhoto(dataUrl: string): Promise<string> {
  sight ??= (async () => {
    const T = await loadClip();
    const [processor, model] = await Promise.all([
      T.AutoProcessor.from_pretrained(MODEL, { revision }),
      // The compressed vision model can't tell items apart, so this one stays at full precision
      T.CLIPVisionModelWithProjection.from_pretrained(MODEL, { revision, dtype: "fp32" }),
    ]);
    return async (src: string) => {
      // Search and report forms both produce base64 JPEGs. Read the bytes locally
      // instead of asking the runtime to fetch a data: URL under connect-src.
      const bytes = Uint8Array.from(atob(src.slice(src.indexOf(",") + 1)), c => c.charCodeAt(0));
      const image = await T.RawImage.fromBlob(new Blob([bytes], { type: "image/jpeg" }));
      const out = await model(await processor(image));
      return pack(out.image_embeds.data);
    };
  })();
  try {
    return await (await sight)(dataUrl);
  } catch (e) {
    sight = null;
    throw e;
  }
}
