"use client";

import { useEffect } from "react";

/** Loads data after mount, and again whenever the loader or the key changes. */
export function useLoad(load: () => unknown, key?: unknown) {
  useEffect(() => {
    const t = setTimeout(load);
    return () => clearTimeout(t);
  }, [load, key]);
}

/** JSON request that throws the server's own message on failure. */
export async function api<T = { ok: true; message?: string }>(url: string, method = "GET", body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => {
    throw new Error("Can’t reach UnLost. Check your connection and try again.");
  });
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || "Something went wrong. Try again.");
  return data;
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
const RUNTIME = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.5";
const MODEL = "Xenova/mobileclip_s0";
let words: Promise<(text: string) => Promise<string>> | null = null;
let sight: Promise<(photo: string) => Promise<string>> | null = null;

function pack(vec: Float32Array): string {
  let top = 0;
  for (const x of vec) top = Math.max(top, Math.abs(x));
  const ints = Int8Array.from(vec, (x) => Math.round((x / top) * 127));
  return btoa(String.fromCharCode(...new Uint8Array(ints.buffer)));
}

/** CLIP embedding of a description. The first call downloads about 43 MB, then it's cached. */
export async function embedText(text: string): Promise<string> {
  words ??= (async () => {
    const T: any = await import(/* @vite-ignore */ /* webpackIgnore: true */ RUNTIME);
    const [tokenizer, model] = await Promise.all([
      T.AutoTokenizer.from_pretrained(MODEL),
      T.CLIPTextModelWithProjection.from_pretrained(MODEL, { dtype: "q8" }),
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
    const T: any = await import(/* @vite-ignore */ /* webpackIgnore: true */ RUNTIME);
    const [processor, model] = await Promise.all([
      T.AutoProcessor.from_pretrained(MODEL),
      // The compressed vision model can't tell items apart, so this one stays at full precision
      T.CLIPVisionModelWithProjection.from_pretrained(MODEL, { dtype: "fp32" }),
    ]);
    return async (src: string) => pack((await model(await processor(await T.RawImage.read(src)))).image_embeds.data);
  })();
  try {
    return await (await sight)(dataUrl);
  } catch (e) {
    sight = null;
    throw e;
  }
}
