"use client";

import Link from "next/link";

export default function AdminError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="adm-gate-wrap">
      <section className="adm-gate">
        <span className="adm-badge" style={{ justifySelf: "start" }}>Recovery</span>
        <h1>Something <span>paused</span></h1>
        <p className="adm-denied">{error.message || "An unexpected error occurred in the admin console."}</p>
        <div className="adm-row">
          <button className="pill spark small" onClick={() => reset()}>Try again</button>
          <Link className="pill ghost small" href="/">Open live site</Link>
        </div>
      </section>
    </div>
  );
}
