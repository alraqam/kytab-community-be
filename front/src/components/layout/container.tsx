import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

const widths = {
  /** Page content (cards grid, club page). */
  default: "max-w-[82rem]",
  /** Reading column (thread, forms). */
  narrow: "max-w-[64rem]",
  /** Header row (kept in line with the content edges). */
  wide: "max-w-[82rem]",
} as const;

export function Container({ width = "default", className, ...rest }: ComponentProps<"div"> & { width?: keyof typeof widths }) {
  return <div className={cn("mx-auto w-full px-4 sm:px-6 lg:px-8", widths[width], className)} {...rest} />;
}
