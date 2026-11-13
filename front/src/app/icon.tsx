import { ImageResponse } from "next/og";

// Placeholder mark from the text wordmark ("kytab | Davra") until the real logo arrives.
export const size = { width: 512, height: 512 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "linear-gradient(135deg, #1f5fa7 0%, #3b7fd0 100%)",
          color: "#ffffff",
          fontSize: 260,
          fontWeight: 700,
          letterSpacing: -12,
        }}
      >
        k<span style={{ opacity: 0.55, margin: "0 18px", fontWeight: 300 }}>|</span>D
      </div>
    ),
    size,
  );
}
