import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import {
  findContentByIdentifier,
  getSeoContentSnapshot,
  getStorySnapshot,
  slugifyText,
} from "@/lib/content-store";
import type { ArticleBodyBlock, AdSlot } from "@/lib/content-store";
import EditorialHeader from "@/components/editorial/EditorialHeader";
import EditorialFooter from "@/components/editorial/EditorialFooter";
import AdPlacement from "@/components/editorial/AdPlacement";
import { ArrowLeft } from "lucide-react";
import { applyArticleSeo } from "@/lib/seo";
import { getFirstBodyImageUrl, getStoryCardImageUrl, STORY_IMAGE_FALLBACK } from "@/lib/story-media";
import { useSyncPublishedContent } from "@/hooks/useSyncPublishedContent";

const TEXT_PLACEHOLDER_PATTERNS = [
  /^add your (first|second|third|fourth)\s+hero story$/i,
  /^add your (first|second|third|fourth)\s+article$/i,
  /^add your .* story$/i,
  /^add your .* article$/i,
  /^add story text$/i,
  /^add (first|second|third|fourth) body paragraph$/i,
  /^upload photo or video$/i,
];

const CAPTION_PLACEHOLDERS = new Set([
  "Upload photo or video",
  "Upload photo",
  "Upload video",
  "Featured image",
  "Featured video",
  "Opening photo — upload image",
  "Upload photo — describe what's shown",
]);

const BLOCKED_IMAGE_PATTERNS = [
  /^\s*$/,
  /^undefined$/i,
  /^null$/i,
  /upload photo or video/i,
  /featured image/i,
  /featured video/i,
  /\/favicon\.png/i,
  /\/og-image\.jpg/i,
  /^blob:/i,
  // SVG charts and diagrams are allowed: an SVG shown through <img> cannot
  // run scripts. Blocking them hid the figures in the April 2026 stories.
];

function isUsableImageUrl(url?: string): boolean {
  const trimmed = (url || "").trim();
  if (!trimmed) return false;
  return !BLOCKED_IMAGE_PATTERNS.some((p) => p.test(trimmed));
}

function isMeaningfulText(value?: string) {
  const trimmed = (value || "").trim();
  if (!trimmed) return false;
  return !TEXT_PLACEHOLDER_PATTERNS.some((pattern) => pattern.test(trimmed));
}

function isMeaningfulCaption(value?: string) {
  const trimmed = (value || "").trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (CAPTION_PLACEHOLDERS.has(trimmed)) return false;
  // Catch any remaining upload/placeholder variants case-insensitively
  if (/^upload (photo|video|image)/i.test(lower)) return false;
  if (/^opening photo/i.test(lower)) return false;
  return true;
}

function hasRealBodyContent(block: ArticleBodyBlock) {
  if (block.type === "text" || block.type === "heading") {
    return isMeaningfulText(block.content);
  }
  if (block.type === "image") {
    return isUsableImageUrl(block.content);
  }
  if (block.type === "video") {
    const content = (block.content || "").trim();
    if (!content) return false;
    if (/upload photo or video/i.test(content)) return false;
    return true;
  }
  return false;
}

function normalizeBylineAuthor(author?: string) {
  const normalized = (author || "").trim();
  if (!normalized) return "The Magorium Staff";
  if (/^magorium$/i.test(normalized)) return "The Magorium Staff";
  if (/^the\s+magorium$/i.test(normalized)) return "The Magorium Staff";
  if (/^(staff|editorial staff|the magorium editorial staff)$/i.test(normalized)) {
    return "The Magorium Staff";
  }
  return normalized;
}

function bylineCreditLabel(author?: string) {
  const normalized = normalizeBylineAuthor(author);
  if (/staff/i.test(normalized)) return "By The Magorium Editorial Staff";
  return `By ${normalized}`;
}

function getBodyImageLayoutClasses(block: ArticleBodyBlock) {
  const width = block.imageWidth || "full";
  const align = block.imageAlign || "center";
  const widthClassMap = { small: "w-full md:w-1/2", medium: "w-full md:w-2/3", large: "w-full md:w-5/6", full: "w-full" } as const;
  const alignClassMap = { left: "mr-auto", center: "mx-auto", right: "ml-auto" } as const;
  return `${widthClassMap[width]} ${alignClassMap[align]}`;
}

function getSecondaryImageLayoutClasses(content: { secondaryImageWidth?: "small" | "medium" | "large" | "full"; secondaryImageAlign?: "left" | "center" | "right" }) {
  const width = content.secondaryImageWidth || "full";
  const align = content.secondaryImageAlign || "center";
  const widthClassMap = { small: "w-full md:w-1/2", medium: "w-full md:w-2/3", large: "w-full md:w-5/6", full: "w-full" } as const;
  const alignClassMap = { left: "mr-auto", center: "mx-auto", right: "ml-auto" } as const;
  return `${widthClassMap[width]} ${alignClassMap[align]}`;
}

function getAdPlacementClasses(placement?: AdSlot["placement"]): string {
  switch (placement) {
    case "mid-left":
      return "float-left mr-6 mb-4 w-full max-w-xs clear-left";
    case "mid-right":
      return "float-right ml-6 mb-4 w-full max-w-xs clear-right";
    case "bottom-left":
      return "mr-auto";
    case "bottom-right":
      return "ml-auto";
    case "bottom-center":
    case "top":
    case "center":
    default:
      return "mx-auto";
  }
}

type ResolvedArticleContent = {
  id: string;
  title: string;
  excerpt: string;
  seoTags?: string[];
  category: string;
  imageUrl: string;
  secondaryImageUrl?: string;
  secondaryImageCaption?: string;
  secondaryImageCitation?: string;
  secondaryImageAlign?: "left" | "center" | "right";
  secondaryImageWidth?: "small" | "medium" | "large" | "full";
  videoUrl?: string;
  author: string;
  date: string;
  body: ArticleBodyBlock[];
  edition: string;
  sources?: string;
  ad?: AdSlot;
};

export default function ArticlePage() {
  useSyncPublishedContent({ enabled: false });
  const { id } = useParams<{ id: string }>();
  const [contentLoaded, setContentLoaded] = useState(false);
  const [content, setContent] = useState<ResolvedArticleContent | undefined>(undefined);

  useEffect(() => {
    let active = true;
    setContentLoaded(false);
    setContent(undefined);

    const hydrate = async () => {
      try {
        const lightweight = await getSeoContentSnapshot();
        if (!active) return;

        // Search heroes and articles TOGETHER so an exact link match always
        // wins over the fuzzy title fallback. Searching articles first let a
        // hero link ("the-cost-of-intelligence--h-…") fuzzy-match an article
        // ("the-new-intelligence-of-yachting--a3") and open the wrong story.
        type Tagged = (typeof lightweight.articles)[number] & { __kind: "article" | "hero" };
        const combined = [
          ...lightweight.articles.map((item) => ({ ...item, __kind: "article" as const })),
          ...lightweight.heroes.map((item) => ({ ...item, __kind: "hero" as const })),
        ] as Tagged[];
        const match = findContentByIdentifier(combined, id || "");
        const articleMatch = match?.__kind === "article"
          ? lightweight.articles.find((item) => item.id === match.id)
          : undefined;
        const heroMatch = match?.__kind === "hero"
          ? lightweight.heroes.find((item) => item.id === match.id)
          : undefined;

        if (articleMatch) {
          const full = await getStorySnapshot("article", articleMatch.id);
          if (!active) return;
          const article = (full as typeof articleMatch) || articleMatch;
          setContent({
            id: article.id,
            title: article.title,
            excerpt: article.excerpt,
            seoTags: article.seoTags,
            category: article.category,
            imageUrl: article.imageUrl,
            secondaryImageUrl: article.secondaryImageUrl,
            secondaryImageCaption: article.secondaryImageCaption,
            secondaryImageCitation: article.secondaryImageCitation,
            secondaryImageAlign: article.secondaryImageAlign,
            secondaryImageWidth: article.secondaryImageWidth,
            videoUrl: article.videoUrl,
            author: article.author || "The Magorium Staff",
            date: article.date,
            body: (article.body || []) as ArticleBodyBlock[],
            edition: article.edition,
            sources: article.sources,
            ad: (article as any).ad,
          });
        } else if (heroMatch) {
          const full = await getStorySnapshot("hero", heroMatch.id);
          if (!active) return;
          const hero = (full as typeof heroMatch) || heroMatch;
          setContent({
            id: hero.id,
            title: hero.title,
            excerpt: hero.excerpt || hero.subtitle,
            seoTags: hero.seoTags,
            category: hero.category,
            imageUrl: hero.imageUrl,
            secondaryImageUrl: hero.secondaryImageUrl,
            secondaryImageCaption: hero.secondaryImageCaption,
            secondaryImageCitation: hero.secondaryImageCitation,
            secondaryImageAlign: hero.secondaryImageAlign,
            secondaryImageWidth: hero.secondaryImageWidth,
            videoUrl: hero.videoUrl,
            author: hero.author || "The Magorium Staff",
            date: hero.date,
            body: (hero.body || []) as ArticleBodyBlock[],
            edition: hero.edition,
            sources: (hero as any).sources,
            ad: (hero as any).ad,
          });
        } else {
          setContent(undefined);
        }
      } finally {
        if (active) setContentLoaded(true);
      }
    };

    void hydrate();
    return () => {
      active = false;
    };
  }, [id]);

  useEffect(() => {
    if (!content) return;

    const cleanAuthor = normalizeBylineAuthor(content.author);

    applyArticleSeo({
      ...content,
      excerpt: isMeaningfulText(content.excerpt) ? content.excerpt : "",
    });

    const schema = {
      "@context": "https://schema.org",
      "@type": "Article",
      "headline": content.title,
      "description": content.excerpt || "",
      "image": content.imageUrl,
      "datePublished": content.date,
      "dateModified": content.date,
      "author": {
        "@type": "Person",
        "name": cleanAuthor
      },
      "publisher": {
        "@type": "Organization",
        "name": "The Magorium",
        "url": "https://www.themagorium.com"
      },
      "mainEntityOfPage": {
        "@type": "WebPage",
        "@id": window.location.href
      }
    };

    let script = document.querySelector(
      'script[data-magorium-schema="article"]'
    );

    if (!script) {
      script = document.createElement("script");
      script.setAttribute(
        "data-magorium-schema",
        "article"
      );
      script.type = "application/ld+json";
      document.head.appendChild(script);
    }

    script.textContent = JSON.stringify(schema);

  }, [content]);

  if (!content) {
    return (
      <div className="min-h-screen bg-background">
        <EditorialHeader />
        <div className="container mx-auto px-4 py-20 text-center">
          <h2 className="font-serif text-3xl text-foreground mb-4">
            {contentLoaded ? "Article Not Found" : "Loading story..."}
          </h2>
          <Link to="/" className="text-primary hover:underline font-sans text-sm">← Back to home</Link>
        </div>
        <EditorialFooter />
      </div>
    );
  }

  const secondaryImage = isUsableImageUrl(content.secondaryImageUrl) ? content.secondaryImageUrl : null;

  return (
    <div className="min-h-screen bg-background">
      <EditorialHeader />

      <div className="relative w-full aspect-[21/9] max-h-[500px] overflow-hidden">
        <img
          src={getStoryCardImageUrl(content.imageUrl, content.body)}
          alt={content.title}
          className="w-full h-full object-cover"
          onError={(event) => {
            const bodyImage = getFirstBodyImageUrl(content.body);
            if (bodyImage && event.currentTarget.src !== bodyImage) { event.currentTarget.src = bodyImage; return; }
            if (!event.currentTarget.src.endsWith(STORY_IMAGE_FALLBACK)) { event.currentTarget.src = STORY_IMAGE_FALLBACK; }
          }}
        />
        <div className="article-overlay absolute inset-0" />
      </div>

      <article className="container mx-auto px-4 max-w-3xl py-10">
        <Link to="/" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-primary transition-colors font-sans mb-8">
          <ArrowLeft className="w-4 h-4" /> Back to stories
        </Link>
        <span className="category-pill mb-4 block w-fit">{content.category}</span>
        <Link to={`/category/${slugifyText(content.category)}`} className="text-xs font-sans text-primary hover:underline">
          View all {content.category} stories
        </Link>
        <h1 className="font-serif text-4xl md:text-5xl lg:text-6xl font-bold text-foreground leading-tight mt-3">
          {content.title}
        </h1>
        {isMeaningfulText(content.excerpt) && (
          <p className="font-sans text-lg text-muted-foreground mt-4">{content.excerpt}</p>
        )}
        <div className="flex items-center gap-3 mt-6 text-sm font-sans text-muted-foreground border-b border-border pb-6">
          <Link to={`/author/${slugifyText(normalizeBylineAuthor(content.author)) || "staff"}`} className="font-medium text-foreground hover:text-primary transition-colors">
            {bylineCreditLabel(content.author)}
          </Link>
          <span className="text-primary">·</span>
          <span>{new Date(content.date).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}</span>
        </div>

    {content.ad && content.ad.placement === "top" && (
          <div className={`my-6 ${getAdPlacementClasses(content.ad.placement)}`}>
            <AdPlacement ad={content.ad} className="w-full" align={/left/.test(content.ad.placement || "") ? "left" : /right/.test(content.ad.placement || "") ? "right" : "center"} />
          </div>
        )}

        {secondaryImage && (
          <figure className={`my-8 ${getSecondaryImageLayoutClasses(content)}`}>
            <img
              src={secondaryImage}
              alt={content.secondaryImageCaption || content.title}
              className="w-full rounded object-cover"
              loading="eager"
              onError={(e) => { const fig = e.currentTarget.closest("figure"); if (fig) (fig as HTMLElement).style.display = "none"; }}
            />
            {(isMeaningfulCaption(content.secondaryImageCaption) || content.secondaryImageCitation) && (
              <div className="mt-3">
                {isMeaningfulCaption(content.secondaryImageCaption) && (
                  <figcaption className="font-sans text-xs text-muted-foreground italic text-center">{content.secondaryImageCaption}</figcaption>
                )}
                {content.secondaryImageCitation && (
                  <span className="block font-sans text-[10px] text-muted-foreground/70 whitespace-nowrap text-right">{content.secondaryImageCitation}</span>
                )}
              </div>
            )}
          </figure>
        )}

        <div className="mt-10 space-y-8">
          {(() => {
            const blocks = content.body ? content.body.filter(hasRealBodyContent) : [];
            const midInsertIndex = Math.ceil(blocks.length / 2);
            const isMidPlacement = content.ad && ["center", "mid-left", "mid-right"].includes(content.ad.placement || "center");
            const rendered: React.ReactNode[] = [];
            blocks.forEach((block, index) => {
              rendered.push(<BodyBlock key={block.id} block={block} articleTitle={content.title} />);
              if (isMidPlacement && content.ad && index === midInsertIndex - 1) {
                rendered.push(
                  <div key={`${content.ad.id}-inline`} className={getAdPlacementClasses(content.ad.placement)}>
                    <AdPlacement ad={content.ad} className="w-full" align={/left/.test(content.ad.placement || "") ? "left" : /right/.test(content.ad.placement || "") ? "right" : "center"} />
                  </div>,
                );
              }
            });
            return rendered;
          })()}
        </div>

        {content.ad && ["bottom-left", "bottom-center", "bottom-right"].includes(content.ad.placement || "center") && (
          <div className={`mt-8 ${getAdPlacementClasses(content.ad.placement)}`}>
            <AdPlacement ad={content.ad} className="w-full" align={/left/.test(content.ad.placement || "") ? "left" : /right/.test(content.ad.placement || "") ? "right" : "center"} />
          </div>
        )}

        {content.sources && content.sources.trim() && (
          <div className="mt-12 pt-6 border-t border-border/30">
            <p className="font-sans text-[10px] text-muted-foreground/50 leading-relaxed tracking-wide">
              <span className="font-semibold text-muted-foreground/60 uppercase tracking-widest text-[9px]">Sources & Verification &nbsp;·&nbsp; </span>
              {content.sources}
            </p>
          </div>
        )}
      </article>

      <EditorialFooter />
    </div>
  );
}

/** The line carrying the brand tagline is always gold. */
function withGoldTagline(text: string): React.ReactNode {
  if (!/where curated becomes legend/i.test(text)) return text;
  return text.split(/(\n)/).map((line, i) =>
    /where curated becomes legend/i.test(line) && line.length < 80 ? <span key={i} className="text-primary">{line}</span> : line,
  );
}

function BodyBlock({ block, articleTitle }: { block: ArticleBodyBlock; articleTitle?: string }) {
  const styledTextClass = [
    block.textStyle === "bold" || block.textStyle === "bold-italic" ? "font-semibold text-foreground" : "text-foreground/90",
    block.textStyle === "italic" || block.textStyle === "bold-italic" ? "italic font-serif" : "",
  ].join(" ");

  if (block.type === "heading") {
    const headingClass = [
      "font-editorial text-2xl md:text-3xl text-foreground mt-10 mb-4 leading-tight",
      block.textStyle === "bold" ? "font-bold" : "font-semibold",
      block.textStyle === "italic" || block.textStyle === "bold-italic" ? "italic" : "",
      block.textStyle === "bold-italic" ? "font-bold" : "",
    ].join(" ");
    return <h2 className={headingClass}>{block.content}</h2>;
  }

  if (block.type === "text") {
    return (
      <div className={`font-sans text-base md:text-lg leading-relaxed whitespace-pre-wrap ${styledTextClass}`}>
        {withGoldTagline(block.content)}
      </div>
    );
  }

  if (block.type === "image") {
    const hasTitle = Boolean((block.title || "").trim());
    const hasCaption = isMeaningfulCaption(block.caption);
    const hasCitation = Boolean(block.citation);
    return (
      <figure className={`my-8 relative ${getBodyImageLayoutClasses(block)}`}>
        {hasTitle && (
          <p className="font-sans text-xs font-semibold text-foreground uppercase tracking-wider mb-1">{block.title}</p>
        )}
        <img
          src={block.content}
          alt={(block.title || "").trim() || (hasCaption ? block.caption : "") || articleTitle || ""}
          className="w-full md:w-4/5 mx-auto block rounded"
          loading="lazy"
          onError={(e) => { const fig = e.currentTarget.closest("figure"); if (fig) (fig as HTMLElement).style.display = "none"; }}
        />
        {(hasCaption || hasCitation) && (
          <div className="mt-3">
            {hasCaption ? <figcaption className="font-sans text-xs text-muted-foreground italic text-center">{block.caption}</figcaption> : null}
            {hasCitation ? <span className="block font-sans text-[10px] text-muted-foreground/70 whitespace-nowrap text-right">{block.citation}</span> : null}
          </div>
        )}
      </figure>
    );
  }

  if (block.type === "video") {
    const hasTitle = Boolean((block.title || "").trim());
    const hasCaption = isMeaningfulCaption(block.caption);
    const hasCitation = Boolean(block.citation);
    return (
      <figure className="my-8 relative">
        {hasTitle && (
          <p className="font-sans text-xs font-semibold text-foreground uppercase tracking-wider mb-1">{block.title}</p>
        )}
        <video src={block.content} controls className="w-full rounded" />
        {(hasCaption || hasCitation) && (
          <div className="mt-3">
            {hasCaption ? <figcaption className="font-sans text-xs text-muted-foreground italic text-center">{block.caption}</figcaption> : null}
            {hasCitation ? <span className="block font-sans text-[10px] text-muted-foreground/70 whitespace-nowrap text-right">{block.citation}</span> : null}
          </div>
        )}
      </figure>
    );
  }

  return null;
}
