import type { Board } from './board'

type Group = [
  parent: number | null,
  title: string,
  common: string | null,
  inherit: boolean,
  combos: [string, string, number | null, string | null][],
]

const groups: Group[] = [
  [null, 'トップ', null, true, []],
  [0, '画面端', null, true, []],
  [1, '飛び始動', '[9][hk]', true, []],
  [
    2,
    '爆弾あり',
    '[2][2][pp]',
    true,
    [
      [
        '画面端 最大ダメージコンボ',
        '[hp] > [hadou][hk] > [syoryu][hp]',
        3820,
        '爆弾の爆発に合わせて強Pを当てる。最後の昇竜は少し遅らせる。',
      ],
      [
        '起き攻め重視コンボ',
        '[mp] > [2][hp] > [tatsumaki][mk]',
        3240,
        '締めの後に前ダッシュで密着。投げと打撃の二択へ。',
      ],
      [
        'ゲージ温存コンボ',
        '[lp] > [mp] > [hadou][mp]',
        2860,
        '追加のドライブゲージを使わずに締めるルート。',
      ],
      [
        'SAゲージ使用コンボ',
        '[hp] > [hadou][hp] > [hadou][hadou][hk]',
        4210,
        'スーパーアーツで倒し切りを狙う。',
      ],
    ],
  ],
  [
    2,
    '爆弾なし',
    null,
    true,
    [
      ['基本の飛び込み', '[mp] > [hp] > [tatsumaki][hk]', 2350, null],
      ['着地から投げ', '[lp+lk]', null, '着地直後に同時押し。'],
    ],
  ],
  [
    1,
    '地上始動',
    null,
    true,
    [
      ['しゃがみ弱K始動', '[2][lk] > [lp] > [hadou][lp]', 1560, '弱攻撃からつなぐ。'],
      ['立ち強P始動', '[hp] > ([hadou][mp],疾駆) > [mk]', 2210, null],
    ],
  ],
  [
    1,
    '投げ始動',
    null,
    true,
    [['前投げ後のセットプレイ', '[6][lp+lk] > [2][2][pp]', null, '爆弾を設置して起き攻め。']],
  ],
  [0, '画面中央', null, true, [['中央からの運び', '[mp] > [hp] > [hadou][hk]', 2470, null]]],
  [7, '差し返し', '[mk]', true, [['中Kから前進', '[6][6] > [hp]', 1600, null]]],
  [7, '飛び始動', '[9][hk]', true, [['飛びからの基本', '[mp] > [hadou][lp]', 2010, null]]],
  [
    0,
    '対空',
    null,
    true,
    [['しゃがみ強P対空', '[2][hp] > [syoryu][mk]', 1780, '相手の飛びを引きつけてから。']],
  ],
  [0, 'パニッシュカウンター', '[hp]', true, [['強P始動', '[6][6] > [mp] > [hadou][hp]', 2890, null]]],
  [11, '大技の反撃', null, false, [['反撃の選択肢', '[2][hp] > [syoryu][hk]', 2500, null]]],
  [0, 'セットプレイ', null, true, []],
]

const labels: Record<string, string> = {
  '7': '↖',
  '8': '↑',
  '9': '↗',
  '4': '←',
  '5': 'N',
  '6': '→',
  '1': '↙',
  '2': '↓',
  '3': '↘',
  lp: '弱P',
  mp: '中P',
  hp: '強P',
  lk: '弱K',
  mk: '中K',
  hk: '強K',
  p: 'P',
  k: 'K',
  hadou: '↓↘→',
  tatsumaki: '↓↙←',
  syoryu: '→↓↘',
  gyakusyoryu: '←↓↙',
  yoga: '←↙↓↘→',
  gyakuyoga: '→↘↓↙←',
  pp: 'PP',
  kk: 'KK',
  ppp: 'PPP',
  kkk: 'KKK',
  '360': '一回転',
  charge28: '下溜め上',
  charge46: '後ろ溜め前',
}

export const demo: Board = {
  account: {
    user_name: 'サンプルプレイヤー',
    page_title: 'キンバリー コンボ研究所',
    page_desc: 'キンバリーのコンボを始動技や画面位置ごとにまとめています。',
    header_str: '',
  },
  game: 'ストリートファイター6',
  entries: Object.entries(labels).map(([source_word, dest_word]) => ({
    source_word,
    dest_word,
    dest_image: '/images/commands/sf6/' + source_word + '.png',
    width: null,
    height: null,
  })),
  nodes: groups.map(([parent, title, common_combo_text, inherit_command], i) => ({
    node_id: i + 1,
    parent_id: parent === null ? null : parent + 1,
    priority: -i,
    title,
    common_combo_text,
    inherit_command,
  })),
  combos: groups
    .flatMap((group, i) =>
      group[4].map(([title, combo_text, damage, description], j) => ({
        node_id: i + 1,
        priority: -j,
        title,
        combo_text,
        damage,
        description,
      })),
    )
    .map((item, i) => ({ ...item, combo_id: i + 1 })),
}
