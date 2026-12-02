// The sample's people, the village map's walkable shapes and its story.

// h: height on the map, in map pixels, where the figure stands nearest
export const CAST = {
  hero: { name: '陸遠', h: 128 },
  girl: { name: '白芷', h: 120 },
  oldman: { name: '周掌櫃', h: 118 },
  fox: { name: '灰狐', h: 124 },
};

export const PARTY = [
  { id: 'hero', max: 140, atk: 26, mmax: 24,
    skills: [{ name: '斷水劍', kind: 'one', mp: 8, power: 44, tip: '斷水劍：重擊一敵' }] },
  { id: 'girl', max: 100, atk: 14, mmax: 48,
    skills: [{ name: '清心訣', kind: 'heal', mp: 8, power: 55, tip: '清心訣：回復一人' },
      { name: '符火', kind: 'all', mp: 12, power: 28, tip: '符火：燒灼眾敵' }] },
];
export const FOES = [
  { id: 'fox', name: '灰狐', max: 170, atk: 18, h: 132, skill: { name: '狐火', power: 15, chance: 0.3 } },
  { id: 'fox', name: '小狐', max: 50, atk: 10, h: 86 },
];

export const FIELD = { img: 'field' };

// the village: the painting's size; walk: shapes the feet may stand in; block: shapes inside those they may not;
// far / near: figures shrink toward the top of the painting (scale near[0] at y = far, near[1] at the bottom)
export const MAP = {
  w: 1536, h: 896, far: 300, near: [0.8, 1.05],
  start: [170, 850],
  walk: [
    // the dirt lane between the fences, up to the inn's front
    [[345, 380], [430, 405], [700, 540], [612, 612], [390, 850], [380, 896], [0, 896], [0, 760]],
    // the porch and the meadow down to the stream
    [[705, 545], [1020, 262], [1100, 200], [1170, 170], [1200, 320], [1225, 560], [1300, 780], [1330, 896], [420, 896], [615, 612]],
  ],
  // the fence along the lane's east side
  block: [[[605, 600], [618, 616], [388, 852], [372, 836]]],
  intro: [
    '北宋年間，汴河下游有座小村，叫柳渡。',
    '這半個月來，村裡的雞鴨夜夜失蹤，有人說，看見溪邊的蘆葦叢裡，亮著兩點綠火。',
    '遊俠陸遠路過此地，正想找間客棧歇腳。',
  ],
  npcs: [
    { id: 'oldman', x: 520, y: 470, dir: 'down', talk: async (S, say) => {
      if (!S.metOld) {
        await say('oldman', '客官，打尖還是住店？……唉，住店的話，夜裡門窗可得關緊些。');
        await say('hero', '掌櫃的，村裡出了什麼事？');
        await say('oldman', '狐狸作祟啊！雞窩裡一地的毛，連李寡婦家看門的黃狗都叼走了。');
        await say('oldman', '前天來了個白衣姑娘，說是龍虎山下來的符師，天天守在溪邊，也不知道成不成。');
        await say('hero', '溪邊……我去看看。');
        S.metOld = true;
      } else await say('oldman', '客官小心，那狐狸夜裡才出來，就在東邊溪口的蘆葦裡。');
    } },
    { id: 'girl', x: 1150, y: 600, dir: 'right', talk: async (S, say) => {
      if (!S.metOld) { await say('girl', '……'); await say(null, '白衣女子望著溪水出神，像是沒聽見你說話。'); return; }
      await say('girl', '你也是為了那隻狐狸來的？');
      await say('hero', '在下陸遠，只是路過。聽掌櫃說，姑娘在這裡守了兩夜。');
      await say('girl', '白芷。這狐狸修了兩百年，能化人形。我的符鎮得住它，卻追不上它。');
      await say('girl', '你的劍快嗎？');
      await say('hero', '……試試便知。');
      await say(null, '白芷加入了隊伍。');
      S.joined = true;
    } },
  ],
  // places that do something when walked into; when: only then, otherwise refuse is said once
  spots: [
    { x: 1255, y: 760, r: 60, when: (S) => S.joined,
      refuse: async (S, say) => { await say('hero', '蘆葦深處黑沉沉的。還是先回村裡問問清楚。'); },
      run: async (S, say, { battle, ending }) => {
        await say(null, '蘆葦一陣窸窣，兩點綠火亮了起來。');
        await say('fox', '嘻嘻……又來兩個送上門的。');
        await say('girl', '陸遠，小心它的狐火！');
        if (!(await battle())) { await say('girl', '……它太快了。先退回去，調好氣息再來。'); return false; }
        await say('fox', '可惡……符師、劍客……北山的大人不會放過你們！');
        await say(null, '灰狐化作一道灰煙，往北山逃去。');
        await say('girl', '北山……原來它背後還有人。');
        await ending();
      } },
  ],
};
