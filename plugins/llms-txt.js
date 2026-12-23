// @ts-check
const fs = require('node:fs');
const path = require('node:path');

/**
 * Parse simple YAML frontmatter from a Markdown/MDX document without external deps.
 * @param {string} raw
 */
function parseFrontmatter(raw) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) return { data: {}, body: raw };
  /** @type {Record<string, string | string[] | boolean>} */
  const data = {};
  for (const line of match[1].split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!m) continue;
    const key = m[1];
    let val = m[2].trim();
    if (val.startsWith('[') && val.endsWith(']')) {
      data[key] = val
        .slice(1, -1)
        .split(',')
        .map((s) => s.trim().replace(/^["']|["']$/g, ''))
        .filter(Boolean);
    } else if (val === 'true' || val === 'false') {
      data[key] = val === 'true';
    } else {
      data[key] = val.replace(/^["']|["']$/g, '');
    }
  }
  return { data, body: match[2] };
}

/**
 * Strip MDX imports, self-closing JSX tags, and Docusaurus truncate markers into clean Markdown.
 * @param {string} body
 */
function cleanMarkdown(body) {
  return body
    .replace(/^import\s+.*$/gm, '')
    .replace(/^<[A-Z][A-Za-z0-9]*\b[^>]*\/>\s*$/gm, '')
    .replace(/<!--\s*truncate\s*-->/g, '')
    .replace(/\{\/\*\s*truncate\s*\*\/\}/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Extract a concise single-line summary from frontmatter description or first prose paragraph.
 * @param {Record<string, any>} data
 * @param {string} body
 */
function extractSummary(data, body) {
  if (typeof data.description === 'string' && data.description.trim()) {
    return data.description.trim();
  }
  const paragraphs = cleanMarkdown(body)
    .split(/\n\n+/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(
      (p) =>
        p &&
        !p.startsWith('#') &&
        !p.startsWith('!') &&
        !p.startsWith('```') &&
        !p.startsWith('|') &&
        !p.startsWith('['),
    );
  const first = (paragraphs[0] || '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_`]/g, '');
  if (first.length <= 200) return first;
  return first.slice(0, 197).replace(/\s+\S*$/, '') + '...';
}

/**
 * Discover all published blog posts sorted newest-first.
 * @param {string} blogDir
 */
function loadBlogPosts(blogDir) {
  if (!fs.existsSync(blogDir)) return [];
  const entries = fs.readdirSync(blogDir, { withFileTypes: true });
  const posts = [];

  for (const entry of entries) {
    let filePath = '';
    if (entry.isDirectory()) {
      for (const candidate of ['index.md', 'index.mdx']) {
        const p = path.join(blogDir, entry.name, candidate);
        if (fs.existsSync(p)) {
          filePath = p;
          break;
        }
      }
    } else if (entry.isFile() && /\.(md|mdx)$/.test(entry.name)) {
      filePath = path.join(blogDir, entry.name);
    }
    if (!filePath) continue;

    const baseName = entry.isDirectory()
      ? entry.name
      : entry.name.replace(/\.(md|mdx)$/, '');
    const dateMatch = baseName.match(/^(\d{4}-\d{2}-\d{2})-(.+)$/);
    const raw = fs.readFileSync(filePath, 'utf8');
    const { data, body } = parseFrontmatter(raw);

    if (data.draft === true || data.unlisted === true) continue;

    const date = typeof data.date === 'string'
      ? data.date.slice(0, 10)
      : dateMatch
        ? dateMatch[1]
        : '';
    const slug = (typeof data.slug === 'string' ? data.slug : dateMatch ? dateMatch[2] : baseName)
      .replace(/^\/+/, '');
    const title = typeof data.title === 'string' ? data.title : slug;
    const tags = Array.isArray(data.tags) ? data.tags : [];
    const cleaned = cleanMarkdown(body);
    const summary = extractSummary(data, cleaned);

    posts.push({ date, slug, title, tags, summary, body: cleaned });
  }

  posts.sort((a, b) => (b.date || '').localeCompare(a.date || '') || a.slug.localeCompare(b.slug));
  return posts;
}

/**
 * Load static Markdown/MDX pages from src/pages.
 * @param {string} pagesDir
 */
function loadPages(pagesDir) {
  const specs = [
    { file: 'index.mdx', slug: 'index', htmlPath: '/', fallbackTitle: 'Home' },
    { file: 'publications.md', slug: 'publications', htmlPath: '/publications', fallbackTitle: 'Publications' },
    { file: 'contact.md', slug: 'contact', htmlPath: '/contact', fallbackTitle: 'Contact' },
  ];
  const pages = [];
  for (const spec of specs) {
    const filePath = path.join(pagesDir, spec.file);
    if (!fs.existsSync(filePath)) continue;
    const raw = fs.readFileSync(filePath, 'utf8');
    const { data, body } = parseFrontmatter(raw);
    const cleaned = cleanMarkdown(body);
    pages.push({
      slug: spec.slug,
      htmlPath: spec.htmlPath,
      mdPath: `/${spec.slug}.md`,
      title: typeof data.title === 'string' ? data.title : spec.fallbackTitle,
      summary: extractSummary(data, cleaned),
      body: cleaned,
    });
  }
  return pages;
}

/**
 * Docusaurus plugin that emits /llms.txt, /llms-full.txt, and clean .md mirrors at build time.
 * Spec: https://llmstxt.org/
 * @param {import('@docusaurus/types').LoadContext} context
 */
module.exports = function llmsTxtPlugin(context) {
  return {
    name: 'llms-txt-plugin',

    async postBuild({ outDir, siteConfig }) {
      const siteDir = context.siteDir;
      const siteUrl = (siteConfig.url || 'https://harz.dev').replace(/\/+$/, '');
      const title = siteConfig.title || 'Dominik Harz';
      const tagline = siteConfig.tagline || '';

      const pages = loadPages(path.join(siteDir, 'src', 'pages'));
      const posts = loadBlogPosts(path.join(siteDir, 'blog'));

      // 1. Emit clean per-page .md mirrors
      for (const page of pages) {
        const mdOut = `# ${page.title}\n\nSource: ${siteUrl}${page.htmlPath}\n\n${page.body}\n`;
        fs.writeFileSync(path.join(outDir, `${page.slug}.md`), mdOut, 'utf8');
      }

      const blogMdDir = path.join(outDir, 'blog');
      fs.mkdirSync(blogMdDir, { recursive: true });
      for (const post of posts) {
        const meta = [
          post.date ? `Date: ${post.date}` : null,
          post.tags.length ? `Tags: ${post.tags.join(', ')}` : null,
          `Source: ${siteUrl}/blog/${post.slug}`,
        ]
          .filter(Boolean)
          .join(' | ');
        const mdOut = `# ${post.title}\n\n${meta}\n\n${post.body}\n`;
        const targetPath = path.join(blogMdDir, `${post.slug}.md`);
        fs.mkdirSync(path.dirname(targetPath), { recursive: true });
        fs.writeFileSync(targetPath, mdOut, 'utf8');
      }

      // 2. Emit /llms.txt following https://llmstxt.org/
      const llmsLines = [
        `# Dominik Harz (${title})`,
        '',
        `> Personal website, technical writing, academic publications, talks, and podcasts of Dominik Harz.${tagline ? ` ${tagline}.` : ''}`,
        '',
        `Full plain-Markdown export of this site: ${siteUrl}/llms-full.txt`,
        '',
        '## Key Pages',
        ...pages.map(
          (p) =>
            `- [${p.title}](${siteUrl}${p.mdPath}) ([HTML](${siteUrl}${p.htmlPath}))${p.summary ? `: ${p.summary}` : ''}`,
        ),
        `- [Full Site Markdown](${siteUrl}/llms-full.txt): Complete plain-Markdown corpus of all pages and blog posts`,
        `- [Atom Feed](${siteUrl}/blog/atom.xml): Syndicated blog feed`,
        `- [RSS Feed](${siteUrl}/blog/rss.xml): Syndicated blog feed`,
        '',
        '## Blog Posts',
        ...posts.map((p) => {
          const prefix = p.date ? `${p.date} - ` : '';
          const desc = p.summary ? `: ${p.summary}` : '';
          return `- [${p.title}](${siteUrl}/blog/${p.slug}.md) ([HTML](${siteUrl}/blog/${p.slug})): ${prefix}${desc.replace(/^:\s*/, '')}`;
        }),
        '',
        '## External Profiles',
        '- [Google Scholar](https://scholar.google.com/citations?user=s6Km5yQAAAAJ): Peer-reviewed publications and citations',
        '- [GitHub](https://github.com/nud3l): Open-source repositories',
        '- [LinkedIn](https://www.linkedin.com/in/dominik-harz): Professional background',
        '- [X (@dom60808)](https://x.com/dom60808): Public commentary',
        '- [Pakt](https://usepakt.ai): Verifiable execution guardrails for autonomous AI agents',
        '- [BOB](https://gobob.xyz): Hybrid Bitcoin-Ethereum L2',
        '',
      ];
      fs.writeFileSync(path.join(outDir, 'llms.txt'), llmsLines.join('\n'), 'utf8');

      // 3. Emit /llms-full.txt
      const fullSections = [
        `# Dominik Harz (${title})`,
        '',
        `Site: ${siteUrl}`,
        `Index: ${siteUrl}/llms.txt`,
        '',
        ...pages.flatMap((p) => [
          '---',
          '',
          `## Page: ${p.title}`,
          `URL: ${siteUrl}${p.htmlPath}`,
          '',
          p.body,
          '',
        ]),
        ...posts.flatMap((p) => [
          '---',
          '',
          `## Blog Post: ${p.title}`,
          `Date: ${p.date || 'unknown'} | URL: ${siteUrl}/blog/${p.slug}${p.tags.length ? ` | Tags: ${p.tags.join(', ')}` : ''}`,
          '',
          p.body,
          '',
        ]),
      ];
      fs.writeFileSync(path.join(outDir, 'llms-full.txt'), fullSections.join('\n'), 'utf8');
    },
  };
};
