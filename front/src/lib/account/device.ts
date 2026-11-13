/**
 * The backend stores the raw User-Agent as the session's `device_label`.
 * This turns it into "Chrome · macOS" and picks an icon kind.
 */
export type DeviceKind = "phone" | "tablet" | "desktop";

export interface DeviceInfo {
  label: string;
  kind: DeviceKind;
}

const BROWSERS: [RegExp, string][] = [
  [/Edg\//, "Edge"],
  [/OPR\/|Opera/, "Opera"],
  [/YaBrowser/, "Yandex Browser"],
  [/Firefox\//, "Firefox"],
  [/Chrome\//, "Chrome"],
  [/Version\/.*Safari\//, "Safari"],
  [/Safari\//, "Safari"],
];

const SYSTEMS: [RegExp, string][] = [
  [/iPhone/, "iPhone"],
  [/iPad/, "iPad"],
  [/Android/, "Android"],
  [/Windows/, "Windows"],
  [/Mac OS X|Macintosh/, "macOS"],
  [/CrOS/, "ChromeOS"],
  [/Linux/, "Linux"],
];

export function describeDevice(userAgent: string): DeviceInfo {
  const ua = userAgent || "";
  const browser = BROWSERS.find(([re]) => re.test(ua))?.[1];
  const system = SYSTEMS.find(([re]) => re.test(ua))?.[1];
  const kind: DeviceKind = /iPad|Tablet/.test(ua) ? "tablet" : /iPhone|Mobile|Android/.test(ua) ? "phone" : "desktop";
  const parts = [browser, system].filter(Boolean);
  return { label: parts.length ? parts.join(" · ") : "Noma'lum qurilma", kind };
}
