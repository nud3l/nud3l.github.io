// @ts-check
// Note: type annotations allow type checking and IDEs autocompletion

const {themes} = require('prism-react-renderer');
const lightCodeTheme = themes.github;
const darkCodeTheme = themes.dracula;

/** @type {() => Promise<import('@docusaurus/types').Config>} */
module.exports = async function createConfigAsync() {
  const math = (await import('remark-math')).default;
  const katex = (await import('rehype-katex')).default;

  return {
    title: 'Navigating Blocks, Proofs, and Agents',
    tagline: 'Adversarial Systems, Formal Verification, and Agentic AI Security',
    favicon: 'img/favicon.ico',

    // Set the production url of your site here
    url: 'https://harz.dev',
    // Set the /<baseUrl>/ pathname under which your site is served
    // For GitHub pages deployment, it is often '/<projectName>/'
    baseUrl: '/',

    // GitHub pages deployment config.
    // If you aren't using GitHub pages, you don't need these.
    organizationName: 'nud3l', // Usually your GitHub org/user name.
    projectName: 'nud3l.github.io', // Usually your repo name.
    deploymentBranch: 'gh-pages', // Branch that GitHub pages will deploy from.

    onBrokenLinks: 'warn',
    markdown: {
      hooks: {
        onBrokenMarkdownLinks: 'warn',
      },
    },

    // Even if you don't use internalization, you can use this field to set useful
    // metadata like html lang. For example, if your site is Chinese, you may want
    // to replace "en" with "zh-Hans".
    i18n: {
      defaultLocale: 'en',
      locales: ['en'],
    },

    presets: [
      [
        'classic',
        /** @type {import('@docusaurus/preset-classic').Options} */
        ({
          docs: false,
          blog: {
            showReadingTime: true,
            onUntruncatedBlogPosts: 'ignore',
            editUrl:
              'https://github.com/nud3l/nud3l.github.io/tree/master/',
            blogSidebarTitle: 'All posts',
            blogSidebarCount: 'ALL',
            remarkPlugins: [math],
            rehypePlugins: [katex],
          },
          sitemap: {
            lastmod: 'date',
            changefreq: 'weekly',
            priority: 0.7,
            ignorePatterns: ['/blog/tags/**'],
          },
          theme: {
            customCss: './src/css/custom.css',
          },
        }),
      ],
    ],
    headTags: [
      {
        tagName: 'link',
        attributes: {
          rel: 'alternate',
          type: 'text/plain',
          href: '/llms.txt',
          title: 'LLMs.txt',
        },
      },
      {
        tagName: 'link',
        attributes: {
          rel: 'me',
          href: 'https://github.com/nud3l',
        },
      },
      {
        tagName: 'link',
        attributes: {
          rel: 'me',
          href: 'https://x.com/dom60808',
        },
      },
      {
        tagName: 'link',
        attributes: {
          rel: 'me',
          href: 'https://www.linkedin.com/in/dominik-harz',
        },
      },
      {
        tagName: 'link',
        attributes: {
          rel: 'me',
          href: 'https://scholar.google.com/citations?user=s6Km5yQAAAAJ',
        },
      },
      {
        tagName: 'script',
        attributes: {
          type: 'application/ld+json',
        },
        innerHTML: JSON.stringify({
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'Person',
              '@id': 'https://harz.dev/#person',
              name: 'Dominik Harz',
              alternateName: ['Dom Harz', 'nud3l'],
              url: 'https://harz.dev',
              image: 'https://github.com/nud3l.png',
              jobTitle: 'Co-Founder & CTO',
              description:
                'Computer scientist, systems engineer, and Co-Founder & CTO of Distributed Crafts (Pakt, BOB, Interlay). PhD from Imperial College London focusing on AI agent security, formal verification, and distributed systems.',
              worksFor: {
                '@type': 'Organization',
                name: 'Distributed Crafts',
                url: 'https://www.distributedcrafts.xyz',
              },
              alumniOf: [
                {
                  '@type': 'CollegeOrUniversity',
                  name: 'Imperial College London',
                  url: 'https://www.imperial.ac.uk',
                },
                {
                  '@type': 'CollegeOrUniversity',
                  name: 'KTH Royal Institute of Technology',
                  url: 'https://www.kth.se',
                },
              ],
              knowsAbout: [
                'AI Agent Security',
                'Formal Verification',
                'Distributed Systems',
                'Zero-Knowledge Proofs',
                'Trusted Execution Environments',
                'Decentralized Finance',
                'Bitcoin Layer 2',
              ],
              sameAs: [
                'https://scholar.google.com/citations?user=s6Km5yQAAAAJ',
                'https://github.com/nud3l',
                'https://www.linkedin.com/in/dominik-harz',
                'https://x.com/dom60808',
                'https://stackexchange.com/users/9738481/dominik-harz',
                'https://usepakt.ai',
                'https://gobob.xyz',
                'https://www.distributedcrafts.xyz',
              ],
            },
            {
              '@type': 'WebSite',
              '@id': 'https://harz.dev/#website',
              url: 'https://harz.dev',
              name: 'Navigating Blocks, Proofs, and Agents',
              description:
                'Adversarial Systems, Formal Verification, and Agentic AI Security by Dominik Harz.',
              publisher: {
                '@id': 'https://harz.dev/#person',
              },
              inLanguage: 'en',
            },
            {
              '@type': 'ProfilePage',
              '@id': 'https://harz.dev/#profile',
              url: 'https://harz.dev/',
              name: 'Dominik Harz',
              isPartOf: {
                '@id': 'https://harz.dev/#website',
              },
              mainEntity: {
                '@id': 'https://harz.dev/#person',
              },
            },
          ],
        }),
      },
    ],
    plugins: [
      'docusaurus-plugin-goatcounter',
      './plugins/llms-txt.js',
    ],
    themeConfig:
      /** @type {import('@docusaurus/preset-classic').ThemeConfig} */
      ({
        image: 'img/social-card.jpg',
        metadata: [
          {name: 'author', content: 'Dominik Harz'},
          {name: 'twitter:creator', content: '@dom60808'},
          {property: 'og:type', content: 'website'},
        ],
        navbar: {
          title: 'Home',
          items: [
            {
              to: '/blog',
              label: 'Blog',
              position: 'left',
            },
            {
              to: '/publications',
              label: 'Publications',
              position: 'left',
            },
          ],
        },
        footer: {
          style: 'dark',
          links: [
            {
              title: 'Contact',
              items: [
                {
                  label: 'X',
                  href: 'https://x.com/dom60808',
                },
                {
                  label: 'GitHub',
                  href: 'https://github.com/nud3l',
                },
                {
                  label: 'LinkedIn',
                  href: 'https://www.linkedin.com/in/dominik-harz',
                },
                {
                  label: 'Google Scholar',
                  href: 'https://scholar.google.com/citations?user=s6Km5yQAAAAJ',
                },
                {
                  label: 'StackExchange',
                  href: 'https://stackexchange.com/users/9738481/dominik-harz',
                },
              ],
            },
          ],
          copyright: `© ${new Date().getFullYear()} Dominik Harz`,
        },
        colorMode: {
          defaultMode: 'dark',
          disableSwitch: true,
          respectPrefersColorScheme: false,
        },
        prism: {
          additionalLanguages: ['solidity', 'rust'],
          theme: lightCodeTheme,
          darkTheme: darkCodeTheme,
        },
        goatcounter: {
          code: 'harz_dev',
        },
      }),
    stylesheets: [
      {
        href: 'https://cdn.jsdelivr.net/npm/katex@0.16.8/dist/katex.min.css',
        type: 'text/css',
        integrity:
          'sha384-GvrOXuhMATgEsSwCs4smOFZETtY0GPSDNNnoGn0vu99EC3Wrt47LNJi6nHM4A8za',
        crossorigin: 'anonymous',
      },
    ],
  };
};
