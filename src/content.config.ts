import { defineCollection, z } from "astro:content";
import { glob } from "astro/loaders";

// Astro 6 uses loader-based collections instead of type: 'content'.
// glob() scans the given directory and loads all matching files.

// Projects collection — feeds the home page "Work" list AND individual
// case-study pages at /projects/[slug]. MDX rather than JSON since finished
// case studies carry a long-form body, not just structured list fields.
const projects = defineCollection({
  loader: glob({ pattern: "**/*.mdx", base: "./src/content/projects" }),
  schema: z.object({
    name: z.string(),
    tagline: z.string(),
    // Key into projectIconMap (src/lib/projectIconMap.ts), which resolves it to a pixelarticons/react component.
    icon: z.string(),
    // Icon color; omitted for the one plain-icon row. Used as-is in both
    // themes unless iconColorDark is also set.
    iconColor: z.string().optional(),
    // Dark-mode override for iconColor — only needed when the light-mode
    // value doesn't have enough contrast against the dark background too.
    iconColorDark: z.string().optional(),
    // Badge background color; omitted for the one plain-icon row.
    badgeColor: z.string().optional(),
    // Dark-mode override for badgeColor, same reasoning as iconColorDark.
    badgeColorDark: z.string().optional(),
    order: z.number().default(0),

    // --- Case-study page only — all optional so a project can appear in the
    // home page list before its case-study page is written. ---
    // Longer dek paragraph shown on the case-study page; falls back to
    // `tagline` when omitted, since the home-page-list tagline is often too
    // short to work as full intro copy.
    description: z.string().optional(),
    // Short first-person blurb shown under the headline on the Projects (home)
    // preview. Falls back to `description` when a project doesn't have one yet.
    summary: z.string().optional(),
    // Which artwork the case-study Overview shows above the headline: a stack of
    // toast notifications, the Undercurrent logo mark, or a CPU utilization card.
    heroArt: z.enum(["toasts", "mark", "cpu-card"]).optional(),
    // Substring of `description` (or `tagline`, as a fallback) to render
    // italicized in the project's own `iconColor`.
    accentPhrase: z.string().optional(),
    // Loom share URL, e.g. https://www.loom.com/share/<id>. Opens in the
    // shared Lightbox when the reader clicks "Watch the overview" — see
    // ProjectLayout.astro and Lightbox.astro.
    loomUrl: z.string().url().optional(),
    // Case-study "properties" row shown next to the overview toggle —
    // matches the fixed Role/Scope fields every finished case study carries.
    role: z.string().optional(),
    scope: z.string().optional(),
    // Kind of project, shown as the "Type" badge on the home preview
    // (e.g. "Redesign", "Design system").
    type: z.string().optional(),
    // Items for the case study's Gallery section: still images and looping
    // videos, each with a short label (e.g. "Before") and caption.
    gallery: z
      .array(
        z.object({
          kind: z.enum(["image", "video"]),
          // image: `src`; video: `webm` + `mp4`.
          src: z.string().optional(),
          // image only: a larger version the Lightbox loads when the tile is
          // clicked (same aspect ratio as `src`). Omit to enlarge `src`.
          fullSrc: z.string().optional(),
          webm: z.string().optional(),
          mp4: z.string().optional(),
          alt: z.string(),
          label: z.string(),
          caption: z.string().default(""),
        }),
      )
      .default([]),
    // Whether the case-study page is finished and should be linked to from
    // the home page list. Stub projects stay `false` until written.
    published: z.boolean().default(false),
  }),
});

export const collections = { projects };
