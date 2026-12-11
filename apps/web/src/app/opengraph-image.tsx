import { ImageResponse } from "next/og";

export const alt = "AfterClass — Student life is better together";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const INK = "#0D2B1D";

/** Social preview card in the brand's flat sticker style. Uses system fonts so it needs no font files. */
export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#F2FAF4",
          padding: 72,
          fontFamily: "sans-serif",
          color: INK,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", fontSize: 54, fontWeight: 800, letterSpacing: -3 }}>
            <span style={{ color: "#11733A" }}>after</span>
            <span>class</span>
            <span style={{ color: "#FFE2CF" }}>.</span>
          </div>
          <div
            style={{
              display: "flex",
              background: "#D4F4BF",
              border: `4px solid ${INK}`,
              borderRadius: 14,
              padding: "12px 22px",
              fontSize: 26,
              fontWeight: 700,
              transform: "rotate(-3deg)",
              boxShadow: `6px 6px 0 ${INK}`,
            }}
          >
            Student life is better together
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 76, fontWeight: 800, lineHeight: 1.04, letterSpacing: -3, maxWidth: 980 }}>
            {"University is hard. Doing it alone shouldn’t be your only option."}
          </div>
          <div style={{ display: "flex", marginTop: 28, fontSize: 30, color: "#41604F", maxWidth: 900 }}>
            A free student community, verified experts and learning support that keeps your work your own.
          </div>
        </div>
        <div style={{ display: "flex", gap: 18 }}>
          {[
            ["Community", "#FFE2CF"],
            ["Marketplace", "#D4F4BF"],
            ["Talent", "#E2F0E6"],
            ["Partners", "#D3EEF5"],
          ].map(([label, color]) => (
            <div key={label} style={{ display: "flex", background: color, border: `4px solid ${INK}`, borderRadius: 14, padding: "10px 24px", fontSize: 28, fontWeight: 700 }}>
              {label}
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
