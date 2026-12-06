import MarkdownIt from "markdown-it";

// Posts as plain text for the search index (see search.ts): the words a
// reader sees, without markup, link URLs or image paths.
//
// Read from markdown-it's token stream rather than by stripping syntax with
// regexes, so anything the parser understands (nested emphasis, reference
// links, tables) comes out right, and HTML entities never need decoding.
const parser = new MarkdownIt({ html: true });
type Token = ReturnType<typeof parser.parse>[number];

function inlineText(tokens: Token[]): string {
  return tokens
    .map((token) => {
      switch (token.type) {
        case "text":
        case "code_inline":
          return token.content;
        case "softbreak":
        case "hardbreak":
          return " ";
        case "image": {
          // Alt text plus the title, which this site uses as the caption.
          const alt = inlineText(token.children ?? []);
          const caption = token.attrGet("title");
          return caption ? `${alt} ${caption}` : alt;
        }
        default:
          // Markup tokens (em_open, link_open, html_inline, …) carry no words.
          return "";
      }
    })
    .join("");
}

/** One line per block (paragraph, heading, list item, code block). */
export function markdownToText(markdown: string): string {
  const blocks: string[] = [];
  for (const token of parser.parse(markdown, {})) {
    if (token.type === "inline") blocks.push(inlineText(token.children ?? []));
    else if (token.type === "fence" || token.type === "code_block")
      blocks.push(token.content);
  }
  return blocks
    .map((block) => block.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

/**
 * The same for an .mdx page's source. MDX adds two things to markdown: JSX
 * tags, which the parser already treats as HTML and drops, and blocks of
 * `import`/`export` statements, removed here. Per the MDX syntax, such a
 * block starts a line with `import` or `export` and runs to the next blank
 * line.
 */
export function mdxToText(source: string): string {
  return markdownToText(
    source
      .split(/\n{2,}/)
      .filter((block) => !/^(import|export)\s/.test(block))
      .join("\n\n"),
  );
}
