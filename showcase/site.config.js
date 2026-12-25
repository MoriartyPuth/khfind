// Everything the shell needs to know about this project. Page text lives in the HTML files.
window.SITE = {
  name: 'khfind',
  native: 'ស្វែងរកតាមសំឡេង', // "search by sound"
  nativeLang: 'km',
  github: 'https://github.com/MoriartyPuth/khfind',
  npm: 'https://www.npmjs.com/package/khfind',
  install: 'npm install khfind',

  // Accent colour for light and dark mode, and the text colour that sits on top of it. Same crimson as khpdf and Neam.
  accent: { light: '#b3192d', onLight: '#ffffff', dark: '#ff6b7d', onDark: '#1a0b0e' },

  // Links in the header.
  menu: [
    { title: 'Docs', href: 'docs/' },
    { title: 'Case studies', href: 'case-studies/' },
    { title: 'Try it', href: 'demo/' },
  ],

  // Every page, in reading order. Drives the sidebar, the previous/next links and search.
  nav: [
    { title: 'Introduction', href: 'docs/' },
    { group: 'Getting started', items: [
      { title: 'Install', href: 'docs/install/' },
      { title: 'Your first search', href: 'docs/first-search/' },
      { title: 'The search tool', href: 'docs/search-tool/' },
    ] },
    { group: 'Guides', items: [
      { title: 'Search a list', href: 'docs/lists/' },
      { title: 'Search inside text', href: 'docs/text/' },
      { title: 'Search documents', href: 'docs/documents/' },
      { title: 'Names and spellings', href: 'docs/names/' },
      { title: 'Khmer toolkit', href: 'docs/toolkit/' },
      { title: 'Website search box', href: 'docs/website/' },
      { title: 'Browser extension', href: 'docs/extension/' },
      { title: 'Word add-in', href: 'docs/word/' },
    ] },
    { group: 'Understand it', items: [
      { title: 'How it works', href: 'docs/how-it-works/' },
      { title: 'Accuracy', href: 'docs/accuracy/' },
      { title: 'Limitations', href: 'docs/limitations/' },
      { title: 'Troubleshooting', href: 'docs/troubleshooting/' },
      { title: 'Reference', href: 'docs/api/' },
    ] },
    { group: 'Case studies', items: [
      { title: 'Overview', href: 'case-studies/' },
      { title: 'Two spellings that look the same', href: 'case-studies/look-alikes/' },
      { title: '800 place names, five ways to search', href: 'case-studies/place-names/' },
    ] },
  ],
};
