import Link from "next/link";

export default function NotFound() {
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
          404 · Not found
        </p>
        <h1 style={{ margin: "0 0 14px", font: "800 clamp(44px, 9vw, 76px)/0.9 var(--display, sans-serif)", textTransform: "uppercase" }}>
          Nothing at this spot.
        </h1>
        <p style={{ margin: "0 0 28px", fontSize: 16, lineHeight: 1.55, opacity: 0.82 }}>
          This link may have been removed or moved. Head back to the campus board to search for an item.
        </p>
        <Link href="/" className="pill spark">
          Back to UnLost
        </Link>
      </div>
    </main>
  );
}
