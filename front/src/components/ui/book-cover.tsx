/* eslint-disable @next/next/no-img-element */
import { cn } from "@/lib/cn";
import { gradientStyle, GRADIENTS, toneFor } from "./palette";

const sizes = {
  /** Thumbnail in lists: no text. */
  xs: { box: "w-10 h-14 rounded-md", text: false },
  sm: { box: "w-14 h-20 rounded-lg", text: false },
  md: { box: "w-28 h-40 rounded-xl", text: true, title: "text-lg", author: "text-[0.625rem]" },
  lg: { box: "w-40 h-56 rounded-2xl", text: true, title: "text-2xl", author: "text-xs" },
  xl: { box: "w-52 h-72 rounded-2xl", text: true, title: "text-[2rem]", author: "text-sm" },
} as const;

interface BookCoverProps {
  title: string;
  author?: string | null;
  src?: string | null;
  tone?: number;
  size?: keyof typeof sizes;
  className?: string;
}

/**
 * Book cover: the real image when there is one, otherwise a gradient with
 * a spine shadow, the title in Cormorant Garamond and the author in italics.
 */
export function BookCover({ title, author, src, tone, size = "md", className }: BookCoverProps) {
  const s = sizes[size];
  const base = cn("relative shrink-0 overflow-hidden shadow-cover", s.box, className);
  if (src) return <img src={src} alt={title} className={cn(base, "object-cover")} />;

  return (
    <div
      role="img"
      aria-label={author ? `${title}, ${author}` : title}
      style={gradientStyle(tone ?? toneFor(title, GRADIENTS), 165)}
      className={base}
    >
      {/* spine */}
      <span aria-hidden className="absolute inset-y-0 left-0 w-[7%] bg-black/25" />
      <span aria-hidden className="absolute inset-y-0 left-[7%] w-px bg-white/10" />
      {s.text && (
        <div aria-hidden className="absolute inset-0 flex flex-col pr-[9%] pl-[16%] text-white/95">
          <span className="mt-[9%] h-px bg-white/25" />
          <span className={cn("mt-auto mb-auto font-serif leading-[1.05]", "title" in s && s.title)}>{title}</span>
          {author && (
            <>
              <span className="h-px bg-white/25" />
              <span className={cn("my-[8%] text-center font-serif italic", "author" in s && s.author)}>{author}</span>
            </>
          )}
        </div>
      )}
    </div>
  );
}
