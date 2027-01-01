import { cosine, decodeVec, SAME_THING, tokenize } from "./clip-match";
import { embedText } from "./client";
import { STUDIO_VECTORS } from "./studio-vectors";

type Category = { id: string; label: string; keywords: string[] };
const prompts: Record<string, string> = {
  keys: "a bunch of metal keys on a keyring",
  charger: "a phone charger with a USB cable",
  bottle: "a reusable water bottle",
  id: "a student ID card",
  earbuds: "wireless earbuds in a charging case",
  calculator: "a scientific calculator",
};

export function titleCategory(title: string, categories: Category[]) {
  const words = new Set(tokenize(title));
  const hits = categories.filter(c => c.id !== "other" &&
    [...(SAME_THING[c.id] ?? []), ...tokenize(c.label), ...c.keywords].some(w => words.has(w.toLowerCase())));
  return hits.length === 1 ? hits[0].id : "";
}

const labels = new Map<string, Promise<string>>();
function labelVector(label: string) {
  if (!labels.has(label)) labels.set(label, embedText(label).catch(() => {
    labels.delete(label);
    return "";
  }));
  return labels.get(label)!;
}

export async function photoCategory(encoded: string, categories: Category[]) {
  const image = decodeVec(encoded);
  if (!image) return "";
  const choices = categories.filter(c => c.id !== "other");
  const rank = (rows: {id: string; score: number}[], threshold: number, margin: number) => {
    const [first, second] = rows.sort((a,b) => b.score - a.score);
    return first && first.score >= threshold && first.score - (second?.score ?? 0) >= margin ? first.id : "";
  };
  // A close visual match can skip the text model entirely.
  const similar = rank(choices.map(({id}) => ({
    id, score: cosine(image, decodeVec(STUDIO_VECTORS[id] || "")) ?? 0,
  })), 0.72, 0.06);
  if (similar) return similar;

  const scores = [];
  for (const {id, label} of choices) {
    const vector = await labelVector(prompts[id] ?? label);
    if (!vector) return "";
    scores.push({ id, score: cosine(image, decodeVec(vector)) ?? 0 });
  }
  return rank(scores, 0.19, 0.018);
}
