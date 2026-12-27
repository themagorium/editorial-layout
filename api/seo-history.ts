import type { VercelRequest, VercelResponse } from "@vercel/node";

async function loadSeoRuntime() {
  try {
    return await import("./lib/seo-runtime.js");
  } catch {
    return await import("./lib/seo-runtime.js");
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const runtime = await loadSeoRuntime();
    const {
      BRAND_NAME,
      DEFAULT_SEO_IMAGE,
      SITE_URL,
      escapeHtml,
      getAuthorPath,
      getPublishedSeoStories,
      renderSeoDocument,
    } = runtime;
    const allStories = await getPublishedSeoStories();
    // /archive/2026-12 is one edition: its own headline, link and stories.
    const requested = String((Array.isArray(req.query?.edition) ? req.query.edition[0] : req.query?.edition) || "");
    const editionStories = /^\d{4}-(0[1-9]|1[0-2])$/.test(requested) ? allStories.filter((s) => s.edition === requested) : [];
    const edition = editionStories.length ? requested : "";
    const editionName = edition
      ? new Date(`${edition}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })
      : "";
    const stories = edition ? editionStories : allStories;
    const sortedStories = stories
      .slice()
      .sort((a, b) => +new Date(b.date) - +new Date(a.date));
    const contributorNames = Array.from(new Set(sortedStories.map((story) => story.author)));

    const leads = editionStories.filter((s) => s.kind === "hero").map((s) => s.title.trim());
    const canonicalUrl = edition ? `${SITE_URL}/archive/${edition}` : `${SITE_URL}/seo-history`;
    const title = edition ? `${BRAND_NAME} | The ${editionName} Edition` : `${BRAND_NAME} SEO History | Author & Writer Credit Archive`;
    const description = edition
      ? `${leads.join(" · ") || "The full edition"}. Where Curated Becomes Legend.`
      : `Visible search history archive for ${BRAND_NAME} showing each article with credited writer and linked author archive.`;
    const keywords = [
      BRAND_NAME,
      "seo history",
      "writer credit",
      "journalist credit",
      "author archive",
      ...contributorNames,
    ].join(", ");

    const byAuthor: Record<string, number> = {};
    sortedStories.forEach((story) => {
      byAuthor[story.author] = (byAuthor[story.author] || 0) + 1;
    });
    const authorRows = Object.entries(byAuthor)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(
        ([name, count]) =>
          `<li><a href="${getAuthorPath(name)}">${escapeHtml(name)}</a> <span class="muted">(${count} credited ${
            count === 1 ? "story" : "stories"
          })</span></li>`,
      )
      .join("");

    const storyRows = sortedStories
      .map(
        (story) =>
          `<li><a href="${story.path}">${escapeHtml(story.title)}</a> <span class="muted">(${escapeHtml(
            story.date,
          )})</span> — <strong>Written by:</strong> <a href="${getAuthorPath(story.author)}">${escapeHtml(
            story.author,
          )}</a></li>`,
      )
      .join("");

    const bodyHtml = `
      <h1>${escapeHtml(edition ? `${BRAND_NAME}: The ${editionName} Edition` : `${BRAND_NAME} SEO History Archive`)}</h1>
      <p class="muted">${escapeHtml(description)}</p>
      <h2>Contributor Credit Ledger</h2>
      <ul>${authorRows}</ul>
      <h2>Story Credit History</h2>
      <ul>${storyRows}</ul>
      <p><a href="/contributors">Contributors</a> · <a href="/sitemap.xml">Sitemap</a></p>
    `;

    const jsonLd = {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "CollectionPage",
          name: edition ? title : `${BRAND_NAME} SEO history`,
          url: canonicalUrl,
          description,
          mainEntity: {
            "@type": "ItemList",
            itemListElement: sortedStories.map((story, index) => ({
              "@type": "ListItem",
              position: index + 1,
              item: {
                "@type": "NewsArticle",
                headline: story.title,
                url: `${SITE_URL}${story.path}`,
                datePublished: story.date,
                author: {
                  "@type": "Person",
                  name: story.author,
                  url: `${SITE_URL}${getAuthorPath(story.author)}`,
                },
              },
            })),
          },
        },
      ],
    };

    const html = renderSeoDocument({
      title,
      description,
      canonicalUrl,
      keywords,
      bodyHtml,
      ogType: "website",
      jsonLd,
      // Shared links to an edition or the archive always show the gold M.
      imageUrl: DEFAULT_SEO_IMAGE,
    });

    res.status(200).setHeader("Content-Type", "text/html; charset=utf-8").send(html);
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : "Failed to render seo history.",
    });
  }
}
