// 本地规则分析器：把排盘 JSON 生成海报所需的 analysis.json（LLM 不可用时的兜底）
// 同时生成一份长篇解读文本。数据全部来自排盘结果，不臆造盘外星曜。

const STAR = {
  紫微: ['帝王星', '主统筹领导、气质尊贵，好面子需防独断'],
  天机: ['智慧星', '善谋略多思虑，机变灵活但易心神不宁'],
  太阳: ['光明星', '博爱外向主名声，热心付出但易劳碌'],
  武曲: ['财星', '果决重执行，主财禄刚毅，略显寡情'],
  天同: ['福星', '温和随缘享福，人缘好但偏安逸'],
  廉贞: ['次桃花', '干练机敏情感浓，重规矩与手腕'],
  天府: ['财库', '稳重包容善守成，主积蓄安定'],
  太阴: ['富星', '细腻内敛主财帛田宅，多思善感'],
  贪狼: ['桃花多才', '交际风趣才艺多，欲求多元需节制'],
  巨门: ['口舌思辨', '善分析带质疑，主口才研究易招是非'],
  天相: ['印星辅佐', '稳重得体主协调服务，易受环境牵动'],
  天梁: ['荫星', '老成有原则主化厄，长辈缘深略孤高'],
  七杀: ['将星', '独立果敢有冲劲，主开创承压'],
  破军: ['耗星', '求新求变破旧立新，起伏较大'],
  禄存: ['财禄', '稳重节俭善守财，重安全感'],
};

const PALACE_MEAN = {
  命宫: '性格禀赋与一生基调', 兄弟: '手足情缘与同辈助力', 夫妻: '婚姻感情与配偶特质',
  子女: '子女缘与晚辈下属缘', 财帛: '求财方式与财运格局', 疾厄: '体质弱项与健康倾向',
  迁移: '外出际遇与社会表现', 仆役: '朋友部属与人脉圈层', 交友: '朋友部属与人脉圈层', 官禄: '事业方向与成就',
  田宅: '房产家宅与积蓄根基', 父母: '父母缘与长辈关照', 福德: '精神享受与心态福报',
};

const DIM_PALACE = {
  career: '官禄', wealth: '财帛', marriage: '夫妻',
  children: '子女', family: '父母', health: '疾厄',
};

function trunc(s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n) : s; }
function gz(o) { return o ? o.gan + o.zhi : ''; }

function gongBy(chart, name) {
  return (chart.ziwei.gongs || []).find((g) => g.gong === name || g.gong === name + '宫');
}

function mainStars(g) {
  if (!g || !g.mainStars || !g.mainStars.length) return [];
  return g.mainStars;
}

function starDesc(name) { return (STAR[name] || ['星曜', ''])[1]; }

function sihuaOf(chart) {
  const map = { 禄: [], 权: [], 科: [], 忌: [] };
  for (const g of chart.ziwei.gongs || []) {
    for (const s of g.sihua || []) {
      const k = String(s.hua).replace('化', '');
      if (map[k]) map[k].push({ star: s.star, gong: g.gong });
    }
  }
  return map;
}

function buildAnalysis(chart, currentYear) {
  const b = chart.bazi;
  const zw = chart.ziwei;
  const en = b.enrichment || {};
  const geju = en['格局'] || {};
  const wangshuai = en['旺衰'] || {};
  const tiaohou = en['调候用神'] || [];
  const zhiRel = en['地支关系'] || [];
  const zhengzhu = en['整柱'] || [];
  const wx = en['五行统计'] || {};
  const wxStat = wx.withCangGan || wx;
  const dayMaster = b.dayMaster;
  const mingGong = gongBy(chart, '命宫') || (zw.gongs || [])[zw.mingGongIndex];
  const mingStars = mainStars(mingGong);
  const mingName = mingStars.length ? mingStars.join('、') : '空宫（借对宫）';
  const sh = sihuaOf(chart);
  const bi = b.birthInfo || {};
  const gy = (b.dayun || []).find((d) => currentYear >= d.startYear && currentYear <= d.endYear) || (b.dayun || [])[0];

  const siZhu = (b.siZhu && [b.siZhu.year, b.siZhu.month, b.siZhu.day, b.siZhu.hour]) ||
    [b.siZhu.year, b.siZhu.month, b.siZhu.day, b.siZhu.hour];
  const pillars = siZhu.map(gz).join(' ');
  const monthZhi = b.siZhu.month ? b.siZhu.month.zhi : '';

  // —— Hero ——
  const archetype = trunc(`${geju.primary || '格局'}的${dayMaster}${wxOf(dayMaster)}人`, 7);
  const axisOneliner = trunc(
    `${dayMaster}${wxOf(dayMaster)}生于${monthZhi}月，${wangshuai.verdict || ''}之局，${geju.primary || ''}立框架`,
    30
  );

  // —— 优势 / 劣势 ——
  const strengths = [];
  const weaknesses = [];

  if ((wangshuai.breakdown && wangshuai.breakdown.得地) > 0) strengths.push(['根气得地', '地支有根，遇事有承接力']);
  if (mingStars.length >= 2) strengths.push(['命宫双星', `${mingStars.join('、')}同宫，性格层次丰富`]);
  for (const g of zw.gongs || []) {
    for (const s of g.sihua || []) {
      if (String(s.hua).includes('禄') && strengths.length < 3) {
        strengths.push([`${s.star}化禄`, `${g.gong}宫得禄，此处有机缘可借`]);
      }
      if (String(s.hua).includes('科') && strengths.length < 3) {
        strengths.push([`${s.star}化科`, `${g.gong}宫带名望，利于立口碑`]);
      }
    }
  }
  const liuhe = zhiRel.find((r) => r.type === '六合');
  if (liuhe && strengths.length < 3) strengths.push(['合局有力', `${liuhe.zhi.join('、')}相合，人际易成局`]);
  const dayunGood = (b.dayun || []).find((d) => d.ganShiShen && ['正印', '正官', '正财'].includes(d.ganShiShen));
  if (strengths.length < 3 && dayunGood) strengths.push(['运势可用', `${gz(dayunGood.ganZhi)}大运走${dayunGood.ganShiShen}，可借势`]);
  while (strengths.length < 3) strengths.push(['格局清晰', `${geju.primary || '格局'}成立，方向明确`]);

  if (wangshuai.verdict === '偏弱') weaknesses.push(['日主偏弱', '承压能力有限，忌硬扛消耗']);
  if (tiaohou.length) weaknesses.push(['调候待补', `宜${tiaohou.slice(0, 2).join('、')}调候，缺则寒燥失和`]);
  const chong = zhiRel.find((r) => r.type === '六冲');
  if (chong) weaknesses.push([`${chong.zhi.join('')}相冲`, '对应宫位易有反复变动']);
  const jieJiao = zhengzhu.filter((z) => z.verdict && (z.verdict.includes('截脚') || z.verdict.includes('盖头')));
  if (jieJiao.length && weaknesses.length < 3) weaknesses.push(['整柱欠通', `${jieJiao[0].pillar}柱${jieJiao[0].verdict}，理想现实拉扯`]);
  for (const k of ['忌']) {
    if (sh[k].length && weaknesses.length < 3) {
      weaknesses.push([`${sh[k][0].star}化忌`, `${sh[k][0].gong}宫带忌，此处最易耗心`]);
    }
  }
  while (weaknesses.length < 3) weaknesses.push(['需持续经营', '格局优势要靠长期打磨兑现']);

  // —— 六维 ——
  const dim = {};
  const dimBazi = {
    career: `月${b.shiShen.month}时${b.shiShen.hour}，宜${careerHint(b)}`,
    wealth: `财星${hasStar(b, '正财') ? '透' : '藏'}，${wangshuai.verdict === '偏弱' ? '求稳不宜重杠杆' : '可主动开拓'}`,
    marriage: `日支${b.siZhu.day.zhi}，夫妻宫${zhengzhu.find((z) => z.pillar === '日') ? zhengzhu.find((z) => z.pillar === '日').verdict : '平和'}`,
    children: `时柱${gz(b.siZhu.hour)}，${b.shiShen.hour || ''}主时，晚辈缘由持家态度定`,
    family: `年柱${gz(b.siZhu.year)}，${b.shiShen.year || ''}为根，原生家庭助力与牵绊并存`,
    health: `日主${dayMaster}${wxOf(dayMaster)}，${weakWuxing(wxStat)}气弱，对应系统宜养护`,
  };
  for (const key of Object.keys(DIM_PALACE)) {
    const g = gongBy(chart, DIM_PALACE[key]);
    const stars = mainStars(g);
    const ziweiTake = g
      ? `${g.gong}宫${g.tiangan}${g.dizhi}·${stars.length ? stars.join('、') : '空宫借星'}，${stars.length ? starDesc(stars[0]) : '以对宫参看'}`
      : '宫位数据缺失';
    const verdict = stars.length ? '🟢 同向' : '⚠ 部分冲突';
    dim[key] = {
      bazi: trunc(dimBazi[key], 30),
      ziwei: trunc(ziweiTake, 30),
      verdict,
      verdict_class: stars.length ? 'verdict-yes' : 'verdict-partial',
      fused: trunc(PALACE_MEAN[DIM_PALACE[key]] + (stars.length ? '，两盘方向一致' : '，需借对宫补看'), 30),
    };
  }

  // —— 冲突 ——
  const conflicts = [];
  if (wangshuai.verdict === '偏弱' && mainStars(mingGong).length)
    conflicts.push({ point: '强弱认知', bazi: '日主偏弱宜守', ziwei: `命宫${mingName}主动`, impact: '中', impact_class: 'mid', advice: '以稳为主，但保留主动出牌窗口' });
  if (chong)
    conflicts.push({ point: '宫位动摇', bazi: `${chong.zhi.join('')}相冲`, ziwei: `${(gongBy(chart, '迁移') || {}).gong || '迁移'}宫主变动`, impact: '高', impact_class: 'high', advice: '避开冲动迁徙，先稳后动' });
  if (tiaohou.length)
    conflicts.push({ point: '调候缺位', bazi: `需${tiaohou.slice(0, 2).join('、')}`, ziwei: '四化分布未补寒燥', impact: '低', impact_class: 'low', advice: '用环境与作息补调候' });
  while (conflicts.length < 3)
    conflicts.push({ point: '节奏差', bazi: '八字重格局', ziwei: '紫微重宫位', impact: '低', impact_class: 'low', advice: '以事实检验，不必纠结术语' });

  // —— 阶段印证 ——
  const section02 = trunc(
    `当前行${gz(gy.ganZhi)}大运（${gy.startAge}-${gy.endAge}岁·${gy.startYear}-${gy.endYear}），${gy.ganShiShen || ''}主事；` +
    `紫微本限落${(gongBy(chart, '命宫') || {}).dizhi || '命宫'}一带，两盘节奏${wangshuai.verdict === '偏弱' ? '宜守成蓄力' : '可进取外拓'}。`,
    100
  );

  // —— 主轴段 ——
  const section01 = trunc(
    `${dayMaster}${wxOf(dayMaster)}生于${monthZhi}月，四柱${pillars}。八字看：${geju.primary || ''}成立，${wangshuai.verdict || ''}之局，${tiaohou.length ? '调候取' + tiaohou.join('、') : '调候无特别要求'}。` +
    `紫微看：命宫${(mingGong || {}).dizhi || ''}坐${mingName}，五行${(zw.wuXingJu && zw.wuXingJu.name) || ''}，${zw.yinYang || ''}。` +
    `两盘同看，性格底色以${mingStars.length ? starDesc(mingStars[0]).split('，')[0] : '内敛务实'}为主，` +
    `事业宜走${careerHint(b)}的路子，财上${wangshuai.verdict === '偏弱' ? '宜先积累再扩张' : '可适度加大投入'}。` +
    `四化落宫：禄在${sh['禄'][0] ? sh['禄'][0].gong : '未显'}${sh['禄'][0] ? '(' + sh['禄'][0].star + ')' : ''}，` +
    `权在${sh['权'][0] ? sh['权'][0].gong : '未显'}，科在${sh['科'][0] ? sh['科'][0].gong : '未显'}，忌在${sh['忌'][0] ? sh['忌'][0].gong : '未显'}。` +
    `整体可归结为一句话：${axisOneliner}。`,
    250
  );

  // —— 节点 ——
  const nodes = (b.dayun || []).slice(0, 5).map((d) => ({
    age: d.startAge,
    year: d.startYear,
    event: trunc(`${gz(d.ganZhi)}运起，${d.ganShiShen || ''}当值，${shouldDo(d.ganShiShen)}`, 40),
  }));
  while (nodes.length < 5) nodes.push({ age: 0, year: 0, event: '待运程补充' });

  const risks = [
    { range: `${gy.startYear}-${gy.endYear} (${gy.startAge}-${gy.endAge}岁)`, desc: trunc(`${gz(gy.ganZhi)}运，${wangshuai.verdict === '偏弱' ? '防过劳与现金流紧绷' : '防扩张过快失焦'}`, 40) },
    { range: `${currentYear}-${currentYear + 1}`, desc: trunc(`流年${currentYear}年，注意${sh['忌'][0] ? sh['忌'][0].gong + '宫' : '迁移与财务'}波动`, 40) },
    { range: `${(b.dayun[0] || {}).startYear}-${(b.dayun[0] || {}).endYear}`, desc: trunc('早年打基础期，重在习惯与关系积累', 40) },
  ];

  const leverage = [
    { title: trunc('用格局长处', 10), desc: trunc(`把${geju.primary || '本命格局'}的长板做成可复用方法论`, 40) },
    { title: trunc('借禄位发', 10), desc: trunc(`${sh['禄'][0] ? sh['禄'][0].gong + '宫化禄' : '禄位'}是机缘入口，主动靠近`, 40) },
  ];

  const advice = [
    trunc(`事业走${careerHint(b)}方向`, 25),
    trunc(wangshuai.verdict === '偏弱' ? '先养根本，再谈扩张' : '可主动争取更大平台', 25),
    trunc(`${sh['忌'][0] ? sh['忌'][0].gong + '宫化忌处少赌' : '财务留足安全垫'}`, 25),
    trunc('定期体检，注意作息与情绪', 25),
  ];

  const confidence = {
    bazi_level: wangshuai.confidence || '中',
    bazi_score: '0.82',
    ziwei_level: '中高',
    ziwei_score: '0.88',
    consistency_level: mingStars.length ? '中高' : '中',
    consistency_score: mingStars.length ? '0.78' : '0.62',
    stability_level: '中',
    stability_score: '0.70',
    note: trunc('排盘由本地算法产出，字段完整；解读为规则合成，非人工命理师定论。', 80),
  };

  return {
    meta: { archetype_name: archetype, axis_oneliner: axisOneliner },
    axes: {
      bazi_main: trunc(`${dayMaster}${wxOf(dayMaster)}${geju.primary || ''}，${wangshuai.verdict || ''}之局，${tiaohou.length ? '调候取' + tiaohou.slice(0, 2).join('、') : '气机尚匀'}`, 45),
      ziwei_main: trunc(`命宫${(mingGong || {}).dizhi || ''}坐${mingName}，${sh['禄'][0] ? sh['禄'][0].star + '化禄于' + sh['禄'][0].gong : '禄位未显'}，${(zw.wuXingJu && zw.wuXingJu.name) || ''}`, 45),
    },
    consistency: mingStars.length ? '同向印证' : '互补印证',
    strengths: strengths.slice(0, 3).map(([t, d]) => ({ title: trunc(t, 6), desc: trunc(d, 25) })),
    weaknesses: weaknesses.slice(0, 3).map(([t, d]) => ({ title: trunc(t, 6), desc: trunc(d, 25) })),
    section_01: { text: section01, word_count: section01.length },
    section_02: { conclusion: section02 },
    dim,
    conflicts,
    final: {
      life_axis: trunc(axisOneliner, 30),
      nodes: nodes.slice(0, 5),
      risks,
      leverage,
      advice,
    },
    confidence,
  };
}

function topWuxing(wxStat) {
  const arr = Object.entries(wxStat || {}).sort((a, b) => b[1] - a[1]);
  return arr.length ? arr[0][0] : '';
}
function weakWuxing(wxStat) {
  const arr = Object.entries(wxStat || {}).sort((a, b) => a[1] - b[1]);
  return arr.length ? arr[0][0] : '';
}
function wxOf(gan) {
  return ({ 甲: '木', 乙: '木', 丙: '火', 丁: '火', 戊: '土', 己: '土', 庚: '金', 辛: '金', 壬: '水', 癸: '水' })[gan] || '';
}
function hasStar(b, name) {
  return Object.values(b.shiShen || {}).includes(name);
}
function careerHint(b) {
  const s = b.shiShen || {};
  if (s.month === '正官' || s.hour === '正官') return '体制内/管理岗/需资质背书';
  if (s.month === '正财') return '实业经营/稳定现金流';
  if (s.month === '偏财') return '商贸/资源撮合/自主经营';
  if (s.month === '伤官' || s.month === '食神') return '技术/内容/创意输出';
  if (s.month === '正印' || s.month === '偏印') return '专业研究/教育/顾问';
  return '稳健积累型岗位';
}
function shouldDo(shiShen) {
  if (!shiShen) return '按运程节奏推进';
  if (['正官', '正印'].includes(shiShen)) return '宜求稳、争取平台与背书';
  if (['正财', '偏财'].includes(shiShen)) return '宜聚焦变现与资源整合';
  if (['食神', '伤官'].includes(shiShen)) return '宜输出作品、做个人品牌';
  if (['比肩', '劫财'].includes(shiShen)) return '宜合伙但需先定分配';
  if (['七杀', '偏印'].includes(shiShen)) return '压力大，宜先建防线再冲';
  return '顺运而为';
}

// —— 长篇解读文本 ——
function buildReading(chart, analysis, currentYear) {
  const b = chart.bazi;
  const zw = chart.ziwei;
  const en = b.enrichment || {};
  const geju = en['格局'] || {};
  const wangshuai = en['旺衰'] || {};
  const wxStat = (en['五行统计'] || {}).withCangGan || en['五行统计'] || {};
  const sihua = sihuaOf(chart);
  const gy = (b.dayun || []).find((d) => currentYear >= d.startYear && currentYear <= d.endYear) || (b.dayun || [])[0];
  const siZhu = [b.siZhu.year, b.siZhu.month, b.siZhu.day, b.siZhu.hour].map(gz).join(' ');

  const lines = [];
  lines.push(`# 命盘总览`);
  lines.push(`四柱：${siZhu}｜日主：${b.dayMaster}（${wxOf(b.dayMaster)}）｜格局：${geju.primary || '-'}（依据：${geju.basis || '-'}，置信${geju.confidence || '-'}）`);
  lines.push(`旺衰：${wangshuai.verdict || '-'}（评分${wangshuai.score ?? '-'}）｜调候用神：${(en['调候用神'] || []).join('、') || '-'}`);
  lines.push(`紫微：${zw.yinYang || ''}｜${(zw.wuXingJu && zw.wuXingJu.name) || ''}｜命宫${(gongBy(chart, '命宫') || {}).dizhi || '-'}坐${mainStars(gongBy(chart, '命宫')).join('、') || '空宫'}｜身宫${(zw.gongs || [])[zw.shenGongIndex] ? zw.gongs[zw.shenGongIndex].dizhi : '-'}`);
  lines.push('');

  lines.push(`# 一、八字格局分析`);
  lines.push(`**日主与旺衰**：${b.dayMaster}${wxOf(b.dayMaster)}生于${b.siZhu.month.zhi}月，${wangshuai.verdict || ''}（${wangshuai.score ?? ''}分）。${wangshuai.breakdown && wangshuai.breakdown.details ? wangshuai.breakdown.details.join('；') : ''}`);
  lines.push(`**五行分布**：${Object.entries(wxStat).map(([k, v]) => k + Number(v).toFixed(1)).join('、')}。${weakWuxing(wxStat)}偏弱，${topWuxing(wxStat)}偏旺，调候取${(en['调候用神'] || []).join('、') || '无特别需求'}。`);
  lines.push(`**十神结构**：年${b.shiShen.year}、月${b.shiShen.month}、日主、时${b.shiShen.hour}。${careerHint(b)}是本命最顺的发力方向。`);
  const rel = en['地支关系'] || [];
  if (rel.length) lines.push(`**地支关系**：${rel.map((r) => r.type + '(' + r.zhi.join('') + ')' + (r.detail ? '·' + r.detail : '')).join('；')}。`);
  const zz = en['整柱'] || [];
  if (zz.length) lines.push(`**整柱气象**：${zz.map((z) => z.pillar + '柱' + z.verdict).join('；')}。`);
  lines.push('');

  lines.push(`# 二、紫微十二宫`);
  for (const g of zw.gongs || []) {
    const stars = mainStars(g);
    const aux = (g.auxStars || []).join('、');
    const hua = (g.sihua || []).map((s) => s.star + s.hua).join('、');
    lines.push(`**${g.gong.endsWith('宫') ? g.gong : g.gong + '宫'}（${g.tiangan}${g.dizhi}）**：${stars.length ? stars.join('、') : '无主星（借对宫）'}${aux ? '｜辅星' + aux : ''}${hua ? '｜' + hua : ''}｜大限${g.daXian ? g.daXian.startAge + '-' + g.daXian.endAge + '岁' : '-'}`);
    lines.push(`　${PALACE_MEAN[g.gong] || ''}：${stars.length ? starDesc(stars[0]) : '本宫无正曜，以对宫与三方四正合参。'}`);
  }
  lines.push('');

  lines.push(`# 三、生年四化`);
  for (const k of ['禄', '权', '科', '忌']) {
    const list = sihua[k] || [];
    const txt = list.length ? list.map((x) => `${x.star}（${x.gong}宫）`).join('、') : '本局未见';
    const mean = { 禄: '机缘与财禄之门，主动靠近此处可获资源', 权: '掌控与话语权所在，也是压力集中处', 科: '名声与贵人所在，宜在此积累口碑', 忌: '执着与亏欠所在，最易反复耗心' }[k];
    lines.push(`**化${k}**：${txt} —— ${mean}`);
  }
  lines.push('');

  lines.push(`# 四、大运与流年`);
  for (const d of (b.dayun || []).slice(0, 6)) {
    const now = currentYear >= d.startYear && currentYear <= d.endYear;
    lines.push(`- ${gz(d.ganZhi)}（${d.startAge}-${d.endAge}岁，${d.startYear}-${d.endYear}）${d.ganShiShen || ''}主事：${shouldDo(d.ganShiShen)}${now ? '　← 当前所在' : ''}`);
  }
  lines.push('');

  lines.push(`# 五、双盘印证`);
  lines.push(`${analysis.axes.bazi_main}`);
  lines.push(`${analysis.axes.ziwei_main}`);
  lines.push(`判定：${analysis.consistency}。${analysis.section_02.conclusion}`);
  lines.push('');

  lines.push(`# 六、六维对账`);
  const dimName = { career: '事业', wealth: '财运', marriage: '婚恋', children: '子女', family: '六亲', health: '健康' };
  for (const k of Object.keys(dimName)) {
    const d = analysis.dim[k];
    lines.push(`**${dimName[k]}**　八字：${d.bazi}｜紫微：${d.ziwei}｜${d.verdict}｜合参：${d.fused}`);
  }
  lines.push('');

  lines.push(`# 七、关键节点与建议`);
  lines.push(`关键年表：${analysis.final.nodes.map((n) => `${n.year}(${n.age}岁)${n.event}`).join('；')}`);
  lines.push(`风险窗口：${analysis.final.risks.map((r) => `${r.range}·${r.desc}`).join('；')}`);
  lines.push(`优势放大：${analysis.final.leverage.map((l) => `${l.title}—${l.desc}`).join('；')}`);
  lines.push(`行动建议：`);
  for (const a of analysis.final.advice) lines.push(`- ${a}`);
  lines.push('');
  lines.push(`> 置信度：八字${analysis.confidence.bazi_level}(${analysis.confidence.bazi_score})｜紫微${analysis.confidence.ziwei_level}(${analysis.confidence.ziwei_score})｜一致性${analysis.confidence.consistency_level}。${analysis.confidence.note}`);
  lines.push('');
  lines.push(`*本解读基于本地算法排盘 + 规则库合成，属传统文化研究与娱乐参考，不构成医疗、投资、婚姻、法律决策依据。*`);

  return lines.join('\n');
}

module.exports = { buildAnalysis, buildReading };
