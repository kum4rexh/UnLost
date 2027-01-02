import qrcode from "qrcode-generator";
import type { CampusItem } from "./campus";

interface PosterTheme {
  ink: string;
  night: string;
  deep: string;
  mid: string;
  bone: string;
  mute: string;
  hot: string;
  hotText: string;
}

function readTheme(): PosterTheme {
  const cs = getComputedStyle(document.documentElement);
  const v = (name: string, fb: string) => cs.getPropertyValue(name).trim() || fb;
  return {
    ink: v("--ink", "#061014"),
    night: v("--night", "#081a20"),
    deep: v("--deep", "#0b242c"),
    mid: v("--hero-mid", "#14434c"),
    bone: v("--bone", "#efece4"),
    mute: v("--mute", "#9fb2b4"),
    hot: v("--hot", "#ff6a3d"),
    hotText: v("--hot-text", "#220601"),
  };
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width <= maxWidth) {
      line = next;
    } else {
      if (line) lines.push(line);
      line = w;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  if (lines.length === maxLines && words.length > 0 && !lines.join(" ").includes(words[words.length - 1])) {
    lines[maxLines - 1] = `${lines[maxLines - 1].replace(/[.,;:\s]+$/, "")}…`;
  }
  return lines;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Generates and downloads a privacy-safe printable PNG poster for any Lost or Found case.
 * Never includes private hidden clues, emails, or personal details.
 */
export async function downloadCasePoster(item: CampusItem, siteName: string, campusLabel: string, caseUrl: string) {
  const W = 1080;
  const H = 1520;
  const t = readTheme();
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable in this browser.");

  // Background matching active theme
  const bg = ctx.createRadialGradient(W * 0.78, H * 0.16, 40, W * 0.5, H * 0.45, H * 0.85);
  bg.addColorStop(0, t.mid);
  bg.addColorStop(0.38, t.deep);
  bg.addColorStop(0.72, t.night);
  bg.addColorStop(1, t.ink);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle architectural grid
  ctx.strokeStyle = "rgba(255,255,255,0.045)";
  ctx.lineWidth = 1;
  for (let x = 0; x <= W; x += 60) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
  }
  for (let y = 0; y <= H; y += 60) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }

  // Outer card frame
  ctx.strokeStyle = "rgba(239,236,228,0.14)";
  ctx.lineWidth = 2;
  roundRect(ctx, 48, 48, W - 96, H - 96, 36);
  ctx.stroke();

  // Brand + Case code top row
  ctx.fillStyle = t.bone;
  ctx.font = "800 40px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  ctx.fillText(siteName || "UnLost", 96, 132);

  ctx.textAlign = "right";
  ctx.fillStyle = t.hot;
  ctx.font = "700 30px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(item.caseCode, W - 96, 128);
  ctx.textAlign = "left";

  // Status badge (LOST ITEM / FOUND ITEM)
  const badgeText = item.kind === "Lost" ? "LOST ITEM — HAVE YOU SEEN IT?" : "FOUND ITEM — IS IT YOURS?";
  ctx.fillStyle = t.hot;
  roundRect(ctx, 96, 182, W - 192, 84, 20);
  ctx.fill();
  ctx.fillStyle = t.hotText;
  ctx.font = "900 42px 'Big Shoulders Display', Impact, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(badgeText, W / 2, 239);
  ctx.textAlign = "left";

  // Item image box
  const imgX = 96;
  const imgY = 304;
  const imgW = W - 192;
  const imgH = 490;
  ctx.save();
  roundRect(ctx, imgX, imgY, imgW, imgH, 28);
  ctx.fillStyle = t.ink;
  ctx.fill();
  ctx.clip();

  const STUDIO_CATEGORIES: Record<string, string> = {
    calculator: "/items/calculator.webp",
    earbuds: "/items/earbuds.webp",
    keys: "/items/keys.webp",
    charger: "/items/charger.webp",
    id: "/items/idcard.webp",
  };
  const imgSrc = item.photo || STUDIO_CATEGORIES[item.category] || "";
  const img = imgSrc ? await loadImage(imgSrc) : null;
  if (img && img.width > 0 && img.height > 0) {
    // Ambient blurred backdrop fills the wide box without harsh sidebars
    ctx.save();
    if ("filter" in ctx) {
      ctx.filter = "blur(24px) saturate(1.1)";
    }
    const bgScale = Math.max(imgW / img.width, imgH / img.height) * 1.12;
    const bgW = img.width * bgScale;
    const bgH = img.height * bgScale;
    ctx.drawImage(img, imgX + (imgW - bgW) / 2, imgY + (imgH - bgH) / 2, bgW, bgH);
    ctx.restore();
    ctx.fillStyle = "rgba(6, 12, 16, 0.56)";
    ctx.fillRect(imgX, imgY, imgW, imgH);

    // Full product photo fitted completely uncropped (contain)
    const pad = 16;
    const fitW = imgW - pad * 2;
    const fitH = imgH - pad * 2;
    const scale = Math.min(fitW / img.width, fitH / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, imgX + (imgW - dw) / 2, imgY + (imgH - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = t.mute;
    ctx.font = "600 30px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("No photo attached", imgX + imgW / 2, imgY + imgH / 2 + 10);
    ctx.textAlign = "left";
  }
  ctx.restore();
  ctx.strokeStyle = "rgba(239,236,228,0.16)";
  ctx.lineWidth = 2;
  roundRect(ctx, imgX, imgY, imgW, imgH, 28);
  ctx.stroke();

  if (!item.photo && img) {
    ctx.fillStyle = t.mute;
    ctx.font = "500 22px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
    ctx.fillText("Illustrative icon — verify details inside the app", 96, imgY + imgH + 34);
  }

  // Title
  ctx.fillStyle = t.bone;
  ctx.font = "900 72px 'Big Shoulders Display', Impact, -apple-system, sans-serif";
  const titleLines = wrapLines(ctx, item.title.toUpperCase(), W - 192, 2);
  let y = 894;
  for (const line of titleLines) {
    ctx.fillText(line, 96, y);
    y += 74;
  }

  // Place & date
  ctx.fillStyle = t.hot;
  ctx.font = "700 32px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  ctx.fillText(`Location: ${item.place}`, 96, y + 18);
  ctx.fillStyle = t.mute;
  ctx.font = "500 28px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  const formattedDate = item.date.split("-").reverse().join("/");
  ctx.fillText(`Date: ${formattedDate}  ·  Around ${item.timeApprox}`, 96, y + 60);

  // Public details (max 2 lines)
  if (item.details) {
    ctx.fillStyle = "rgba(239,236,228,0.88)";
    ctx.font = "400 26px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
    const dLines = wrapLines(ctx, item.details, W - 192, 2);
    let dy = y + 114;
    for (const line of dLines) {
      ctx.fillText(line, 96, dy);
      dy += 36;
    }
  }

  // Bottom QR action strip
  const boxY = 1170;
  const boxH = 224;
  ctx.fillStyle = "rgba(6,16,20,0.72)";
  roundRect(ctx, 96, boxY, W - 192, boxH, 28);
  ctx.fill();
  ctx.strokeStyle = "rgba(239,236,228,0.16)";
  ctx.stroke();

  // Scannable QR code
  const qr = qrcode(0, "M");
  qr.addData(caseUrl);
  qr.make();
  const n = qr.getModuleCount();
  const qrSize = 176;
  const pad = 12;
  const qrX = 124;
  const qrY = boxY + (boxH - qrSize) / 2;
  ctx.fillStyle = "#ffffff";
  roundRect(ctx, qrX, qrY, qrSize, qrSize, 16);
  ctx.fill();
  const cell = (qrSize - pad * 2) / n;
  ctx.fillStyle = "#061014";
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.isDark(r, c)) {
        ctx.fillRect(qrX + pad + c * cell, qrY + pad + r * cell, Math.ceil(cell), Math.ceil(cell));
      }
    }
  }

  const textX = qrX + qrSize + 36;
  ctx.fillStyle = t.bone;
  ctx.font = "800 36px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  ctx.fillText(item.kind === "Lost" ? "Found this item?" : "Is this yours?", textX, boxY + 86);
  ctx.fillStyle = t.mute;
  ctx.font = "400 25px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  ctx.fillText("Scan the QR code to reply privately", textX, boxY + 130);
  ctx.fillText("with verified institute sign-in.", textX, boxY + 164);

  // Footer
  ctx.fillStyle = t.mute;
  ctx.font = "500 22px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(`${siteName || "UnLost"}  ·  ${campusLabel || "ABV-IIITM Gwalior"}  ·  ${caseUrl.replace(/^https?:\/\//, "")}`, W / 2, 1446);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Could not generate poster image.");
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${item.caseCode.toLowerCase()}-poster.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
