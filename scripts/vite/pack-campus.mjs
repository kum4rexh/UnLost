import { readFileSync, statSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

// Identical bytes after decompression. Keep the originals for older browsers.
export function packCampus() {
  for (const name of ["campus.glb", "map.json"]) {
    const src = new URL("../../public/campus/" + name, import.meta.url);
    const dest = new URL(src.href + ".gzip.bin");
    if ((statSync(dest, { throwIfNoEntry: false })?.mtimeMs ?? 0) >= statSync(src).mtimeMs) continue;
    writeFileSync(dest, gzipSync(readFileSync(src), { level: 9 }));
  }
}
