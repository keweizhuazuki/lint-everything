// Optional design task. The playground and scanner don't need a rasterizer.
// Use @resvg/resvg-js 2.6.2 and Segoe UI, Consolas and Microsoft YaHei locally.
// Pass font file paths as arguments to use a specific set of installed fonts.
const { Resvg } = require('@resvg/resvg-js');
const fs = require('node:fs');
const path = require('node:path');
const web = path.join(__dirname, '..', 'web');
const original = fs.readFileSync(path.join(web, 'social.svg'), 'utf8');
const brand = original.slice(0, original.indexOf('  <g font-size="75"'));
const csv = original.slice(original.indexOf('<g font-family="Consolas,monospace" fill="#173e32">'));
const fontFiles = process.argv.slice(2);
const dark = '#173e32', coral = '#ff957d', mint = '#85e6b1', red = '#c33b26';
const zhFont = 'Microsoft YaHei, sans-serif', mono = 'Consolas,Microsoft YaHei,monospace';

function write(file, svg) {
  const font = { fontFiles, loadSystemFonts: !fontFiles.length };
  const png = new Resvg(svg, { font }).render().asPng();
  fs.writeFileSync(path.join(web, file + '.png'), png);
}
const line = (x, y, text, color, size = 72) =>
  `<text x="${x}" y="${y}" font-size="${size}" font-weight="700" fill="${color}">${text}</text>`;
const stroke = (x, y, w, color) =>
  `<path d="M${x} ${y}h${w}" fill="none" stroke="${color}" stroke-width="5" stroke-linecap="round"/>`;
function card(chinese, headline, description, content) {
  return brand + (chinese ? `<g font-family="${zhFont}">` : '<g letter-spacing="-3">') +
    headline + '</g>' +
    `<text x="73" y="451" font-size="31" fill="#d5ebdf" ${chinese ? 'font-family="Microsoft YaHei"' : ''}>${description}</text>
    <text x="73" y="567" font-family="Consolas,monospace" font-size="23" fill="#a0c4b7">CLI  /  Agent Skill  /  GitHub Action</text>
  </g>` + content;
}

function panels(chinese, copy) {
  const header = copy ? 'draft.md' : 'package.json';
  const hint = copy ? 'ai-link' : 'missing-script';
  const first = copy ? (chinese ? '报名日期' : 'Date') : 'build';
  const second = copy ? (chinese ? '附件' : 'File') : 'test';
  const a = copy ? (chinese ? '待补充' : 'TBD') : 'tsc';
  const b = copy ? 'notes.pdf' : 'node --test';
  const badge = copy ? (chinese ? '临时工作区' : 'Session only') : 'npm run build';
  const subhead = copy ? (chinese ? '附件链接' : 'Attachment link') : 'README.md';
  const value = copy ? '<tspan fill="#c33b26" font-weight="700">sandbox:</tspan>/mnt/data/…' :
    'npm run <tspan fill="#c33b26" font-weight="700">ship</tspan>';
  return `<g font-family="${mono}" fill="${dark}">
    <g transform="translate(0 -10) rotate(6 974 228)">
      <rect x="811" y="78" width="372" height="281" rx="19" fill="#fffefa"/>
      ${line(839, 123, header, dark, 23)}
      <path d="M811 147h372m-372 55h372m-372 54h372" stroke="#d4dfd7" stroke-width="2"/>
      <g font-size="23"><text x="840" y="183">${first}</text><text x="840" y="238">${second}</text>
        <text x="1150" y="183" text-anchor="end">${a}</text><text x="1150" y="238" text-anchor="end">${b}</text></g>
      <rect x="826" y="269" width="342" height="62" rx="9" fill="${copy ? '#ffede4' : '#d5f6df'}"/>
      ${line(844, 310, badge, copy ? red : '#007044', 29)}
    </g>
    <g transform="translate(0 23) rotate(-5 946 450)">
      <rect x="754" y="337" width="414" height="211" rx="19" fill="#06241e" opacity=".3" transform="translate(1 12)"/>
      <rect x="754" y="337" width="414" height="211" rx="19" fill="#fffefa" stroke="#c5d7ce" stroke-width="2"/>
      ${line(784, 384, subhead, dark, 23)}
      <path d="M754 406h414" stroke="#d4dfd7" stroke-width="2"/>
      <text x="783" y="465" font-size="${copy ? 29 : 32}">${value}</text>
      <path d="m${copy ? 784 : 925} 479${' 9-5 9 5'.repeat(copy ? 7 : 4)}" stroke="${red}" stroke-width="3" fill="none"/>
      <text x="783" y="517" font-size="21" fill="#b63422">× ${hint}</text>
    </g>
  </g></svg>`;
}

write('social', original);
write('social-zh', card(true,
  line(70, 266, '周报写了', 'white') + line(384, 266, '128 人。', coral) +
  line(70, 365, '明细只有', 'white') + line(384, 365, '118 人。', mint) +
  stroke(383, 241, 225, coral) + stroke(386, 385, 226, mint),
  '把 AI 写的数字和原表核对一遍。',
  csv.replace('report.md', 'launch.md').replace('font-size="32">Signups: ', 'font-family="Microsoft YaHei" font-size="29">注册总数为 ')
    .replace('128</tspan>', '128</tspan> 人').replace('m939 479', 'm938 479')));

write('social-scripts', card(false,
  line(70, 266, 'The docs say', 'white', 67) + line(459, 266, 'ship.', coral, 67) +
  line(70, 362, 'The script is', 'white', 67) + line(431, 362, 'build.', mint, 67) +
  stroke(458, 244, 121, coral) + stroke(432, 383, 141, mint),
  'Check your README against your code.', panels(false, false)));

write('social-scripts-zh', card(true,
  line(70, 266, '文档写着', 'white') + line(383, 266, 'ship。', coral) +
  line(70, 365, '应该用', 'white') + line(310, 365, 'build。', mint) +
  stroke(382, 243, 148, coral) + stroke(310, 385, 173, mint),
  '让 README 里的命令经得起复制粘贴。', panels(true, false)));

write('social-copy', card(false,
  line(70, 266, 'Ready to send?', 'white', 67) + line(70, 362, 'The link is', 'white', 67) +
  line(376, 362, 'private.', coral, 67) + stroke(374, 383, 201, coral),
  'Catch temporary links in AI drafts.', panels(false, true)));

write('social-copy-zh', card(true,
  line(70, 266, '这份终稿，', 'white') + line(70, 365, '附件', 'white') +
  line(225, 365, '打不开。', coral) + stroke(225, 385, 213, coral),
  '发出去之前，先查一遍 AI 留下的临时链接。', panels(true, true)));
