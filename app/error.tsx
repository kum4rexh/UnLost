"use client";

import Link from "next/link";

export default function AppError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main
      style={{
        minHeight: "100svh",
        display: "grid",
        placeItems: "center",
        padding: "32px 20px",
        background: "var(--ink, #061014)",
        color: "var(--bone, #efece4)",
        textAlign: "center",
      }}
    >
      <div style={{ maxWidth: 460 }}>
        <p style={{ margin: "0 0 12px", fontSize: 13, letterSpacing: "0.14em", textTransform: "uppercase", color: "var(--hot, #ff6438)", fontWeight: 700 }}>
          Something interrupted this view
        </p>
        <h1 style={{ margin: "0 0 14px", font: "800 clamp(44px, 9vw, 76px)/0.9 var(--display, sans-serif)", textTransform: "uppercase" }}>
          We lost that frame.
        </h1>
        <p style={{ margin: "0 0 28px", fontSize: 16, lineHeight: 1.55, opacity: 0.82 }}>
          Your reports and claims are safe. Try reloading this view or head back to the board.
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, justifyContent: "center" }}>
          <button type="button" className="pill spark" onClick={reset}>
            Try again
          </button>
          <Link href="/" className="pill ghost">
            Back to UnLost
          </Link>
        </div>
      </div>
    </main>
  );
}
