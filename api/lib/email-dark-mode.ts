// Dark mode for every Magorium email. Without this, mail apps flip the brand
// colors themselves (indigo turned lilac, green turned mint). In dark mode the
// email is deep indigo with gold headlines and cream text, never purple.
const TEXT: Record<string, string> = {
  "#262065": "dm-gold", "#8f6a0e": "dm-gold", "#dbb870": "dm-gold", "#0b5d3b": "dm-greeting",
  "#1f1d2b": "dm-cream", "#55526a": "dm-soft", "#8a847a": "dm-quiet", "#ffffff": "dm-white",
};
const BACKGROUND: Record<string, string> = {
  "#f4f2ee": "dm-page", "#ffffff": "dm-card", "#262065": "dm-masthead", "#dbb870": "dm-rule",
};

const HEAD = `<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<style>
  :root { color-scheme: light dark; supported-color-schemes: light dark; }
  @media (prefers-color-scheme: dark) {
    .dm-page { background: #100d2e !important; }
    .dm-card { background: #1b1747 !important; }
    .dm-masthead { background: #262065 !important; }
    .dm-rule { background: #dbb870 !important; }
    .dm-button { background: #dbb870 !important; }
    .dm-button a { color: #1b1747 !important; }
    .dm-gold { color: #dbb870 !important; }
    .dm-greeting { color: #ecd49b !important; }
    .dm-white { color: #fffffe !important; }
    .dm-cream { color: #f3eee2 !important; }
    .dm-soft { color: #dcd6c8 !important; }
    .dm-quiet { color: #c2bbad !important; }
    .dm-line { border-color: #3d3775 !important; }
    .dm-hide { display: none !important; }
    .dm-show { display: block !important; max-height: none !important; }
  }
</style>`;

const DARK_SIGNATURE = `<img class="dm-show" src="https://www.themagorium.com/email/signature-millie-dark.png" width="140" height="103" alt="" style="display:none;width:140px;height:auto;margin:0 0 6px -6px;border:0;outline:none;text-decoration:none;mso-hide:all;">`;

export function withDarkMode(html: string): string {
  return html
    .replace('<meta name="color-scheme" content="light">', HEAD)
    .replace(/<(\w+)((?:\s[^<>]*?)?)\sstyle="([^"]*)"/g, (tag, name: string, attrs: string, style: string) => {
      if (/\bclass="/.test(attrs)) return tag;
      const classes: string[] = [];
      const color = style.match(/(?:^|;)\s*color:(#[0-9a-f]{6})/i)?.[1].toLowerCase();
      const background = style.match(/(?:^|;)\s*background:(#[0-9a-f]{6})/i)?.[1].toLowerCase();
      if (color && TEXT[color]) classes.push(TEXT[color]);
      if (background && BACKGROUND[background]) classes.push(/border-radius/.test(style) ? "dm-button" : BACKGROUND[background]);
      if (/border-top:/.test(style)) classes.push("dm-line");
      return classes.length ? `<${name} class="${classes.join(" ")}"${attrs} style="${style}"` : tag;
    })
    // Some mail apps always flip pure white, so the card is one shade off it.
    .replace(/background:#ffffff/g, "background:#fffffe")
    .replace(/<img (src="[^"]*signature-millie-(?:v2|gold)\.png"[^>]*>)/, (_m, rest: string) => `<img class="dm-hide" ${rest}\n              ${DARK_SIGNATURE}`);
}
