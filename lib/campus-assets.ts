/** The packed file also works on static hosts that don’t compress GLB responses. */
export async function campusBytes(name: "map.json" | "campus.glb", signal: AbortSignal) {
  const url = "/campus/" + name;
  if ("DecompressionStream" in window) {
    try {
      const packed = await fetch(url + ".gzip.bin", { signal });
      if (packed.ok && packed.body) {
        const bytes = packed.body.pipeThrough(new DecompressionStream("gzip"));
        return await new Response(bytes).arrayBuffer();
      }
    } catch (error) {
      if (signal.aborted) throw error;
    }
  }
  const full = await fetch(url, { signal });
  if (!full.ok) throw new Error("Campus data unavailable");
  return full.arrayBuffer();
}
