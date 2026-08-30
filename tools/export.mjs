#!/usr/bin/env node
/**
 * 群家人卡牌.xlsx → shared/src/data/*.generated.ts 导出工具
 *
 * 无第三方依赖：内嵌最小 ZIP 解压 + OOXML(sharedStrings / sheet XML) 解析。
 *
 * 用法：
 *   node export.mjs            # 生成数据文件（默认）
 *   node export.mjs --debug    # 打印各 sheet 原始表格结构（调试用）
 *
 * 权威数据源：仓库根目录 群家人卡牌.xlsx
 * 产物：shared/src/data/cards.generated.ts、characters.generated.ts（勿手改，改 xlsx 后重跑）
 */

import { inflateRawSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(__dirname, '..');
const XLSX_PATH = join(REPO_ROOT, '群家人卡牌.xlsx');
const OUT_DIR = join(REPO_ROOT, 'shared', 'src', 'data');

// ─────────────────────────── ZIP 解压 ───────────────────────────

/** 解析 ZIP 本地文件头，返回 Map<文件名, Buffer>（仅支持 store/deflate） */
function parseZip(buf) {
  const entries = new Map();
  let offset = 0;
  while (offset + 30 <= buf.length) {
    const sig = buf.readUInt32LE(offset);
    if (sig === 0x02014b50) break; // 中央目录结束
    if (sig !== 0x04034b50) { offset += 1; continue; }
    const flags = buf.readUInt16LE(offset + 6);
    const method = buf.readUInt16LE(offset + 8);
    const compSize = buf.readUInt32LE(offset + 18);
    const nameLen = buf.readUInt16LE(offset + 26);
    const extraLen = buf.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const name = buf.toString('utf8', nameStart, nameStart + nameLen);
    const dataStart = nameStart + nameLen + extraLen;
    const dataEnd = dataStart + compSize;
    if (!name.endsWith('/')) {
      const data = buf.subarray(dataStart, dataEnd);
      entries.set(name, method === 8 ? inflateRawSync(data) : data);
    }
    offset = dataEnd;
  }
  return entries;
}

// ─────────────────────────── XML 工具 ───────────────────────────

function unescapeXml(s) {
  return s
    .replace(/&#10;/g, '\n')
    .replace(/&#13;/g, '\r')
    .replace(/&#9;/g, '\t')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/** 解析 sharedStrings.xml → 字符串数组 */
function parseSharedStrings(xml) {
  const out = [];
  const siRe = /<si>([\s\S]*?)<\/si>/g;
  for (const m of xml.matchAll(siRe)) {
    const parts = [];
    for (const t of m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)) parts.push(unescapeXml(t[1]));
    out.push(parts.join(''));
  }
  return out;
}

/** 解析 workbook.xml + rels → 按 sheet 顺序返回 [{name, file}] */
function parseWorkbook(wbXml, relsXml) {
  const relMap = new Map();
  for (const m of relsXml.matchAll(/<Relationship[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g)) {
    // Target 相对于 xl/ 目录（如 "worksheets/sheet1.xml"），拼成 zip 内完整路径
    relMap.set(m[1], 'xl/' + m[2].replace(/^\//, ''));
  }
  const sheets = [];
  for (const m of wbXml.matchAll(/<sheet[^>]*name="([^"]*)"[^>]*r:id="([^"]+)"/g)) {
    sheets.push({ name: unescapeXml(m[1]), file: relMap.get(m[2]) });
  }
  return sheets;
}

/** 解析单个 sheet XML → {row: {col: value}}（col 为 "A"/"B"/...，value 为字符串或数字） */
function parseSheet(xml, sharedStrings) {
  const table = new Map();
  const rowRe = /<row[^>]*r="(\d+)"[^>]*>([\s\S]*?)<\/row>/g;
  for (const rm of xml.matchAll(rowRe)) {
    const rowNum = Number(rm[1]);
    const row = new Map();
    // 注意顺序：自闭合 <c .../> 分支必须在前，否则 .../> 会被当成开放标签的 > 吃掉后续 cell
    const cellRe = /<c\b[^>]*?\/>|<c\b[^>]*>[\s\S]*?<\/c>/g;
    for (const cm of rm[2].matchAll(cellRe)) {
      const raw = cm[0];
      const selfClosed = raw.endsWith('/>');
      const rMatch = /r="([A-Z]+)\d+"/.exec(raw);
      if (!rMatch) continue;
      const col = rMatch[1];
      const tMatch = /t="([^"]+)"/.exec(raw);
      const t = tMatch ? tMatch[1] : 'n';
      let value;
      if (selfClosed) {
        value = '';
      } else {
        const vMatch = /<v>([\s\S]*?)<\/v>/.exec(raw);
        if (t === 's' && vMatch) value = sharedStrings[Number(vMatch[1])] ?? '';
        else if (t === 'inlineStr') {
          const isParts = [];
          for (const t2 of raw.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)) isParts.push(unescapeXml(t2[1]));
          value = isParts.join('');
        } else if (vMatch) value = vMatch[1];
        else value = '';
      }
      row.set(col, value);
    }
    table.set(rowNum, row);
  }
  return table;
}

function colToIndex(col) {
  let n = 0;
  for (const ch of col) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1; // 0-based
}

// ─────────────────────────── 数据映射（唯一权威依据） ───────────────────────────

/** 卡牌名称 → [cardType, subType]（对应 Enums.ts 中的类型联合） */
const CARD_TYPE_MAP = {
  杀: ['basic', 'sha'],
  闪: ['basic', 'shan'],
  桃: ['basic', 'tao'],
  南蛮入侵: ['jinang', 'nanman'],
  万箭齐发: ['jinang', 'wanjian'],
  桃园结义: ['jinang', 'taoyuan'],
  五谷丰登: ['jinang', 'wugu'],
  无中生有: ['jinang', 'wuzhong'],
  顺手牵羊: ['jinang', 'shunshou'],
  过河拆桥: ['jinang', 'guochai'],
  决斗: ['jinang', 'juedou'],
  无懈可击: ['jinang', 'wuxie'],
  乐不思蜀: ['jinang', 'le'],
  兵粮寸断: ['jinang', 'bingliang'],
  闪电: ['jinang', 'shandian'],
  诸葛连弩: ['equipment', 'weapon'],
  雌雄双股剑: ['equipment', 'weapon'],
  寒冰剑: ['equipment', 'weapon'],
  青釭剑: ['equipment', 'weapon'],
  青龙偃月刀: ['equipment', 'weapon'],
  丈八蛇矛: ['equipment', 'weapon'],
  贯石斧: ['equipment', 'weapon'],
  方天画戟: ['equipment', 'weapon'],
  八卦阵: ['equipment', 'armor'],
  仁王盾: ['equipment', 'armor'],
  '+1马': ['equipment', 'defensive_horse'],
  '-1马': ['equipment', 'offensive_horse'],
};

/**
 * 延时锦囊效果文本。
 * 注意：xlsx「延时锦囊牌-7张」分表的行内容错位（闪电行写的是乐不思蜀规则、
 * 乐不思蜀行写的是兵粮规则、兵粮行写的是闪电规则），
 * 以《开发规范及详细规则文档.md》2.5.2.1 判定阶段为准修正如下。
 */
const DELAYED_EFFECT = {
  乐不思蜀: '判定结果不为红桃则跳过本回合出牌阶段；判定结果为红桃则判定区移除，无效果。',
  兵粮寸断: '判定结果不为梅花则跳过本回合摸牌阶段；判定结果为梅花则判定区移除，无效果。',
  闪电: '判定结果为黑桃 2-9 则自己受到 3 点雷电伤害，闪电弃置；否则闪电移动到下家判定区。',
};

/** 角色名称 → characterId */
const CHARACTER_ID_MAP = {
  可钦董: 'keqindong',
  'Ceng德忠': 'cengdezhong',
  晓婷: 'xiaoting',
  邱锦鲤: 'qiujinli',
  子琪: 'ziqi',
  梅梅: 'meimei',
  小彩彩: 'xiaocaicai',
  阿花: 'ahua',
  大橘: 'daju',
  曾大: 'zengda',
};

/**
 * 角色性别映射。
 * 依据技能文本推断：子琪「女性角色的普通攻击对你无效」→ 男性；阿花「你攻击男性角色」→ 女性。
 * 其余为占位推断，⚠️ 待用户确认后修正。
 */
const GENDER_MAP = {
  可钦董: 'male',
  'Ceng德忠': 'male',
  晓婷: 'female',
  邱锦鲤: 'male',
  子琪: 'male',
  梅梅: 'female',
  小彩彩: 'female',
  阿花: 'female',
  大橘: 'male',
  曾大: 'male',
};

const SUIT_BLOCK = new Set(['黑桃', '梅花', '红桃', '方块']);

/** 中文花色 → 枚举值 */
const SUIT_ENUM_MAP = {
  黑桃: 'spade',
  红桃: 'heart',
  梅花: 'club',
  方块: 'diamond',
};

/** "1（A）"/"2"/"10"/"11（J）" → 1..13 */
function parsePoint(s) {
  const m = /^(\d+)/.exec(s);
  if (!m) throw new Error(`无法解析点数: ${s}`);
  return Number(m[1]);
}

/** "3张" → 3 */
function parseCount(s) {
  const m = /^(\d+)/.exec(s);
  if (!m) throw new Error(`无法解析数量: ${s}`);
  return Number(m[1]);
}

/** 从分表构建 {牌名称 → 核心效果} */
function buildEffectMap(tables, sheetNames) {
  const map = new Map();
  for (const { name, table } of tables) {
    if (!sheetNames.includes(name)) continue;
    for (const [, row] of table) {
      const cardName = row.get('A');
      const effect = row.get('C');
      if (cardName && effect && cardName !== '牌名称') map.set(cardName, effect);
    }
  }
  return map;
}

/** 从装备分表构建 {牌名称 → 攻击范围} */
function buildRangeMap(tables) {
  const map = new Map();
  for (const { name, table } of tables) {
    if (name !== '装备牌-20张') continue;
    for (const [, row] of table) {
      const cardName = row.get('A');
      const dist = row.get('D');
      if (cardName && cardName !== '牌名称') {
        const m = /攻击范围(\d+)/.exec(dist ?? '');
        if (m) map.set(cardName, Number(m[1]));
      }
    }
  }
  return map;
}

// ─────────────────────────── 生成 ───────────────────────────

function generateCards(totalTable) {
  const cards = [];
  const perSubTypeSeq = new Map();
  let currentSuit = null;

  for (const [rowNum, row] of totalTable) {
    if (rowNum === 1) continue; // 表头
    const suitCell = row.get('A');
    if (SUIT_BLOCK.has(suitCell)) currentSuit = suitCell;
    const pointCell = row.get('B');
    if (!pointCell) continue; // 空行（如合并单元格的非首行）
    if (row.get('C') === '10张') continue; // 底部"角色牌"汇总行

    const suit = SUIT_BLOCK.has(suitCell) ? suitCell : currentSuit;
    const suitEnum = SUIT_ENUM_MAP[suit];
    if (!suitEnum) throw new Error(`卡牌总表 r${rowNum} 花色未知: ${suit}`);
    const number = parsePoint(pointCell);
    const count = parseCount(row.get('C'));
    const names = ['D', 'E', 'F'].map((c) => row.get(c)).filter((v) => v && v.length > 0);
    if (names.length !== count) {
      throw new Error(`卡牌总表 r${rowNum} 数量不一致: 声明 ${count} 张但列出 ${names.length} 张 (${names.join('/')})`);
    }
    for (const name of names) {
      const mapped = CARD_TYPE_MAP[name];
      if (!mapped) throw new Error(`卡牌总表 r${rowNum} 出现未知卡牌名: ${name}`);
      const [cardType, subType] = mapped;
      const seq = (perSubTypeSeq.get(subType) ?? 0) + 1;
      perSubTypeSeq.set(subType, seq);
      cards.push({ name, cardType, subType, suit: suitEnum, number });
    }
  }
  return cards;
}

function generateCharacters(charTable) {
  const chars = [];
  let current = null;
  for (const [, row] of charTable) {
    const name = row.get('A');
    const skillName = row.get('C');
    if (name && name !== '角色名称') {
      const characterId = CHARACTER_ID_MAP[name];
      if (!characterId) throw new Error(`角色表中未知角色: ${name}`);
      current = {
        characterId,
        name,
        hpMax: Number(row.get('B')),
        note: row.get('F') ?? '',
        gender: GENDER_MAP[name] ?? 'male',
        skills: [],
      };
      chars.push(current);
    }
    if (skillName && current) {
      current.skills.push({
        skillId: `${current.characterId}_s${current.skills.length + 1}`,
        name: skillName,
        description: row.get('D') ?? '',
        triggerType: row.get('E') === '被动' ? 'passive' : 'active',
      });
    }
  }
  return chars;
}

function jsString(s) {
  return JSON.stringify(s);
}

function tsHeader(extraNote) {
  const hash = createHash('sha256').update(readFileSync(XLSX_PATH)).digest('hex').slice(0, 12);
  const lines = [
    '// ⚠️ 本文件由 tools/export.mjs 从 群家人卡牌.xlsx 自动生成，请勿手改。',
    `// 数据源哈希: ${hash}（改 xlsx 后重新运行: npm run export）`,
  ];
  if (extraNote) lines.push(...extraNote.split('\n').map((l) => `// ${l}`));
  return lines.join('\n') + '\n';
}

function writeCardsTs(cards, effectMap, rangeMap) {
  const lines = [];
  lines.push(tsHeader(
    '⚠️ 「延时锦囊牌-7张」分表行内容错位，效果文本已按《开发规范及详细规则文档.md》2.5.2.1 修正（乐=红桃、兵粮=梅花、闪电=黑桃2-9）。',
  ));
  lines.push('export interface GeneratedCardSpec {');
  lines.push('  cardId: string;');
  lines.push('  name: string;');
  lines.push("  cardType: 'basic' | 'jinang' | 'equipment';");
  lines.push("  subType: 'sha' | 'shan' | 'tao' | 'nanman' | 'wanjian' | 'taoyuan' | 'wugu' | 'wuzhong' | 'shunshou' | 'guochai' | 'juedou' | 'wuxie' | 'le' | 'bingliang' | 'shandian' | 'weapon' | 'armor' | 'defensive_horse' | 'offensive_horse';");
  lines.push("  suit: 'spade' | 'heart' | 'club' | 'diamond';");
  lines.push('  number: number; // 1-13（A=1, J=11, Q=12, K=13）');
  lines.push('  effectDesc: string;');
  lines.push('  range?: number; // 武器攻击范围');
  lines.push('}');
  lines.push('');
  lines.push('export const GENERATED_CARDS: GeneratedCardSpec[] = [');
  for (const c of cards) {
    const effect = DELAYED_EFFECT[c.name] ?? effectMap.get(c.name) ?? '';
    const range = rangeMap.get(c.name);
    const rangeStr = range ? `, range: ${range}` : '';
    lines.push(
      `  { cardId: ${jsString(`${c.subType}_${String(perSubTypeIndex(c)).padStart(2, '0')}`)}, name: ${jsString(c.name)}, cardType: ${jsString(c.cardType)}, subType: ${jsString(c.subType)}, suit: ${jsString(c.suit)}, number: ${c.number}, effectDesc: ${jsString(effect)}${rangeStr} },`,
    );
  }
  lines.push('];');
  lines.push('');
  return lines.join('\n');
}

// perSubTypeIndex 需要与 generateCards 中的 seq 一致：按生成顺序编号
let _seqMap = new Map();
function perSubTypeIndex(c) {
  const key = `${c.subType}`;
  const n = (_seqMap.get(key) ?? 0) + 1;
  _seqMap.set(key, n);
  return n;
}

function writeCharactersTs(chars) {
  const lines = [];
  lines.push(tsHeader(
    '⚠️ gender 字段为占位推断，待用户确认 10 名角色真实性别后修正 tools/export.mjs 中的 GENDER_MAP。',
  ));
  lines.push('export interface GeneratedSkillSpec {');
  lines.push('  skillId: string;');
  lines.push('  name: string;');
  lines.push('  description: string;');
  lines.push("  triggerType: 'active' | 'passive';");
  lines.push('}');
  lines.push('');
  lines.push('export interface GeneratedCharacterSpec {');
  lines.push('  characterId: string;');
  lines.push('  name: string;');
  lines.push('  hpMax: number;');
  lines.push('  note: string;');
  lines.push("  gender: 'male' | 'female';");
  lines.push('  skills: GeneratedSkillSpec[];');
  lines.push('}');
  lines.push('');
  lines.push('export const GENERATED_CHARACTERS: GeneratedCharacterSpec[] = [');
  for (const ch of chars) {
    lines.push('  {');
    lines.push(`    characterId: ${jsString(ch.characterId)},`);
    lines.push(`    name: ${jsString(ch.name)},`);
    lines.push(`    hpMax: ${ch.hpMax},`);
    lines.push(`    note: ${jsString(ch.note)},`);
    lines.push(`    gender: ${jsString(ch.gender)},`);
    lines.push('    skills: [');
    for (const s of ch.skills) {
      lines.push(`      { skillId: ${jsString(s.skillId)}, name: ${jsString(s.name)}, description: ${jsString(s.description)}, triggerType: ${jsString(s.triggerType)} },`);
    }
    lines.push('    ],');
    lines.push('  },');
  }
  lines.push('];');
  lines.push('');
  return lines.join('\n');
}

const DEBUG = process.argv.includes('--debug');

function main() {
  const xlsx = readFileSync(XLSX_PATH);
  const zip = parseZip(xlsx);
  const sharedStrings = parseSharedStrings(zip.get('xl/sharedStrings.xml').toString('utf8'));
  const sheets = parseWorkbook(
    zip.get('xl/workbook.xml').toString('utf8'),
    zip.get('xl/_rels/workbook.xml.rels').toString('utf8'),
  );

  console.log(`[export] xlsx sheets: ${sheets.map((s) => s.name).join(' / ')}`);

  const parsed = sheets.map((s) => ({
    name: s.name,
    file: s.file,
    table: parseSheet(zip.get(s.file).toString('utf8'), sharedStrings),
  }));

  if (DEBUG) {
    for (const { name, table } of parsed) {
      console.log(`\n========== SHEET: ${name} ==========`);
      for (const [rowNum, row] of table) {
        const cells = [];
        for (const [col, val] of row) {
          if (val !== '' && val != null) cells.push(`${col}=${JSON.stringify(String(val).slice(0, 40))}`);
        }
        if (cells.length) console.log(`  r${rowNum}: ${cells.join(' | ')}`);
      }
    }
    return;
  }

  const totalTable = parsed.find((s) => s.name === '卡牌总表').table;
  const charTable = parsed.find((s) => s.name === '角色牌-10张').table;
  const cards = generateCards(totalTable);
  const chars = generateCharacters(charTable);
  const effectMap = buildEffectMap(parsed, ['基本牌-53张', '延时锦囊牌-7张', '非延时锦囊牌-34张', '装备牌-20张']);
  const rangeMap = buildRangeMap(parsed);

  // ── 校验 ──
  const total = cards.length;
  const byType = (t) => cards.filter((c) => c.cardType === t).length;
  const byName = new Map();
  for (const c of cards) byName.set(c.name, (byName.get(c.name) ?? 0) + 1);
  console.log(`[校验] 总牌数: ${total}（期望 114）${total === 114 ? '✅' : '❌'}`);
  console.log(`[校验] 基本牌: ${byType('basic')}（期望 53）| 锦囊: ${byType('jinang')}（期望 41）| 装备: ${byType('equipment')}（期望 20）`);
  console.log(`[校验] 角色: ${chars.length}（期望 10）| 技能: ${chars.reduce((n, c) => n + c.skills.length, 0)}（期望 22）`);

  // 矩阵 vs 分表 数量对比
  const sheetCount = new Map();
  for (const { name, table } of parsed) {
    if (!['基本牌-53张', '延时锦囊牌-7张', '非延时锦囊牌-34张', '装备牌-20张'].includes(name)) continue;
    for (const [, row] of table) {
      const n = row.get('A');
      const cnt = row.get('E');
      if (n && n !== '牌名称' && cnt) sheetCount.set(n, Number(cnt));
    }
  }
  console.log('\n[对比] 卡牌总表矩阵 vs 分表数量（仅列出不一致）:');
  let mismatch = 0;
  const allNames = new Set([...byName.keys(), ...sheetCount.keys()]);
  for (const n of [...allNames].sort()) {
    const m = byName.get(n) ?? 0;
    const s = sheetCount.get(n);
    if (s !== undefined && s !== m) {
      mismatch++;
      console.log(`  ❌ ${n}: 矩阵=${m} 分表=${s}`);
    }
  }
  if (mismatch === 0) console.log('  ✅ 全部一致');

  // ── 写出 ──
  mkdirSync(OUT_DIR, { recursive: true });
  const cardsTs = writeCardsTs(cards, effectMap, rangeMap);
  const charsTs = writeCharactersTs(chars);
  writeFileSync(join(OUT_DIR, 'cards.generated.ts'), cardsTs);
  writeFileSync(join(OUT_DIR, 'characters.generated.ts'), charsTs);
  console.log(`\n[生成] shared/src/data/cards.generated.ts（${cards.length} 张）`);
  console.log(`[生成] shared/src/data/characters.generated.ts（${chars.length} 名角色）`);
}

main();
