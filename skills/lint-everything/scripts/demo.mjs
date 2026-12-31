// Real inputs for the CLI and playground. Both run scan() without special rules.
export function demo(fixed = false, language = 'en') {
  const zh = language === 'zh';
  const label = zh ? '注册总数为 ' : 'Signups: ';
  const labelEnd = zh ? ' 人' : '';
  const total = fixed ? 118 : 128;
  const link = fixed ? 'signups.csv' : 'signups-final.csv';
  const memo = [
    zh ? '# 上线周报' : '# Launch report',
    '',
    label + total + labelEnd,
    '',
    '[' + (zh ? '查看渠道明细' : 'See channel counts') + '](' + link + ')',
  ];
  if (!fixed) memo.push('', (zh ? '来源' : 'Source') + ' · turn' + '0search3');
  return {
    files: [
      { path: 'launch.md', content: memo.join('\n') },
      { path: 'signups.csv', content: 'channel,signups\nweb,72\nmobile,46\n' },
    ],
    config: { facts: [{ id: 'signup-total', from: 'signups.csv', sum: 'signups',
      in: 'launch.md', match: label + '{value}' + labelEnd }] },
  };
}
