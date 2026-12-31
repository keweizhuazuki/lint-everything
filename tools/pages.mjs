import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { labels } from '../web/i18n.mjs';
import { scenarioURL } from '../web/scenarios.mjs';

const descriptions = {
  report: {
    en: ['The report says 128. The data says 118.', 'Check an AI-written report against its CSV. Edit a value to see how the result changes.'],
    zh: ['AI 写的周报多了 10 个人', '报告写了 128 人，表格里只有 118 人。改一行数据，看看交付前能不能拦住这个错。'],
  },
  scripts: {
    en: ['The README says ship. The script is build.', 'Catch a missing npm script and a focused test before someone follows your instructions.'],
    zh: ['照着 README 操作，第一条命令就报错了', '文档写着 ship，项目里只有 build 和 test。把 README 和代码放在一起检查。'],
  },
  copy: {
    en: ['A final draft with a private link', 'Check AI-generated drafts for temporary links, unfinished passages and internal citation tokens.'],
    zh: ['这份终稿，读者打不开附件', '试试在发出文稿之前，找出临时链接、占位文字和读者看不懂的内部引用。'],
  },
};

const esc = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const locales = { en: 'en', zh: 'zh-CN' };

function localize(html, base, lang, sample) {
  const zh = lang === 'zh';
  const t = labels[lang];
  const href = code => scenarioURL(base, code, sample).href;
  const path = href(lang).slice(base.length);
  const up = '../'.repeat(path.split('/').length - 1);
  const [title, description] = descriptions[sample][lang].map(esc);
  const image = 'social' + (sample === 'report' ? '' : '-' + sample) + (zh ? '-zh' : '') + '.png';
  const head = t[sample + 'Head'];
  const end = zh ? '。' : '.';
  const metadata = [
    '<meta property="og:type" content="website">',
    '<meta property="og:locale" content="' + (zh ? 'zh_CN' : 'en_US') + '">',
    '<meta property="og:url" content="' + href(lang) + '">',
    '<meta property="og:title" content="' + title + ' · Lint Everything">',
    '<meta property="og:description" content="' + description + '">',
    '<meta property="og:image" content="' + base + image + '">',
    '<meta property="og:image:width" content="1280">',
    '<meta property="og:image:height" content="640">',
    '<meta property="og:image:alt" content="' + title + '">',
    '<meta name="twitter:card" content="summary_large_image">',
    '<link rel="canonical" href="' + href(lang) + '">',
    ...Object.entries(locales).map(([code, locale]) =>
      '<link rel="alternate" hreflang="' + locale + '" href="' + href(code) + '">'),
    '<title>' + title + ' · Lint Everything</title>',
  ].join('\n  ');
  const output = html
    .replace('<html lang="en">', '<html lang="' + locales[lang] + '" data-example="' + sample +
      '" data-language="' + (path ? lang : '') + '">')
    .replace(/<meta name="description" [^>]*>/, '<meta name="description" content="' + description + '">')
    .replace('<!-- preview -->', metadata)
    .replace(/(href|src)="(icon\.svg|style\.css|app\.mjs)"/g, '$1="' + up + '$2"')
    .replace('class="brand" href="./"', 'class="brand" href="' + (up || './') + (zh ? 'zh/' : '') + '"')
    .replace(/(<[^<>]* data-t="(\w+)"[^<>]*>)[^<>]*(<\/\w+>)/g,
      (_, start, key, finish) => start + esc(t[key]) + finish)
    .replace('<button id="lang" class="plain">中文</button>', '<button id="lang" class="plain">' + (zh ? 'English' : '中文') + '</button>')
    .replace(/<h1 id="headline">.*?<\/h1>/, '<h1 id="headline">' + esc(head[0]) + '<em>' + esc(head[1]) +
      '</em>' + end + '<br>' + esc(head[2]) + '<strong>' + esc(head[3]) + '</strong>' + end + '</h1>');
  return { path, output, image };
}

export async function buildPages(out, base) {
  const html = await readFile(new URL('../web/index.html', import.meta.url), 'utf8');
  const urls = [];
  for (const sample of Object.keys(descriptions)) {
    for (const lang of Object.keys(locales)) {
      const { path, output, image } = localize(html, base, lang, sample);
      const bytes = await readFile(join(out, image));
      if (bytes.readUInt32BE(16) !== 1280 || bytes.readUInt32BE(20) !== 640 || bytes.length >= 1000000)
        throw new Error('Invalid preview size for ' + image);
      await mkdir(join(out, path), { recursive: true });
      await writeFile(join(out, path, 'index.html'), output);
      urls.push('  <url><loc>' + base + path + '</loc></url>');
    }
  }
  await writeFile(join(out, 'sitemap.xml'), [
    '<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls, '</urlset>', '',
  ].join('\n'));
}
