"use client";

/**
 * Last-resort error screen, shown only if the root layout itself fails. It replaces the whole
 * document and cannot rely on the global stylesheet, so the brand styles are inlined here.
 */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en-GB">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          background: "#F2FAF4",
          color: "#0D2B1D",
          fontFamily: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
        }}
      >
        <title>Something went wrong · AfterClass</title>
        <main style={{ maxWidth: 560, margin: "0 auto", padding: "48px 24px" }}>
          <p style={{ fontSize: 26, fontWeight: 800, letterSpacing: "-0.06em", margin: 0, color: "#11733A" }}>
            after<span style={{ color: "#0D2B1D" }}>class</span>
            <span style={{ color: "#FFE2CF" }}>.</span>
          </p>
          <h1 style={{ fontSize: 36, lineHeight: 1.1, margin: "40px 0 0" }}>Something went wrong on our side</h1>
          <p style={{ fontSize: 18, lineHeight: 1.5, color: "#41604F" }}>Please try again in a moment.</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 14, marginTop: 28 }}>
            <button
              type="button"
              onClick={() => retry()}
              style={{
                minHeight: 44,
                padding: "10px 18px",
                borderRadius: 12,
                border: "1.5px solid #0D2B1D",
                background: "#11733A",
                color: "#FFFFFF",
                font: "inherit",
                fontWeight: 700,
                cursor: "pointer",
                boxShadow: "3px 3px 0 0 #0D2B1D",
              }}
            >
              Try again
            </button>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a
              href="/"
              style={{
                display: "inline-flex",
                alignItems: "center",
                minHeight: 44,
                padding: "10px 18px",
                borderRadius: 12,
                border: "1.5px solid #0D2B1D",
                background: "#FFFFFF",
                color: "#0D2B1D",
                fontWeight: 700,
                textDecoration: "none",
                boxSizing: "border-box",
              }}
            >
              Back to the home page
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
