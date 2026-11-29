"""Skill data for the kRO skills the server lacks (tools/kro_new_skills.json): Druid / Karnos / Alitea and the newer
4th-job skills. Source: Divine Pride kRO descriptions (.cache/divine-pride/skill/<id>.json) for level ratios, hits,
type, element, prerequisites and cast times; the stat term (+x% per STR/DEX/INT/POW/CON/SPL, then x BaseLv/100) comes
from Ragna-Promenade (JP measurements) where they list it, else an estimate (marked "coefSrc": "est").
Decision (user, 2026-11-29): Divine Pride ratios + JP stat terms.
usage: python build_kro_skill_data.py  -> tools/kro_skill_data.json + report of what could not be read"""
import glob
import json
import os
import re

here = os.path.dirname(os.path.abspath(__file__))
cache = os.path.join(here, '..', '.cache', 'divine-pride')
NEW = json.load(open(os.path.join(here, 'kro_new_skills.json'), encoding='utf-8'))
COLOR = re.compile(r'\^[0-9a-fA-F]{6}')

# Korean name -> Aegis name, from every cached kRO skill (new ones + skill-ko scan of the 4th-job range)
KO = {}
for d in ('skill', 'skill-ko'):
    for f in glob.glob(os.path.join(cache, d, '*.json')):
        try:
            x = json.load(open(f, encoding='utf-8'))
        except ValueError:
            continue
        if x.get('name') and x.get('databaseName') and re.search('[가-힣]', x['name']):
            KO.setdefault(re.sub(r'\s*\(.*\)$', '', x['name']).replace(' ', ''), x['databaseName'])

JOB = {'DR': 'Druid', 'KR': 'Karnos', 'AT': 'Alitea', 'DK': 'Dragon_Knight', 'IG': 'Imperial_Guard', 'MT': 'Meister', 'BO': 'Biolo',
       'SHC': 'Shadow_Cross', 'ABC': 'Abyss_Chaser', 'AG': 'Arch_Mage', 'EM': 'Elemental_Master', 'CD': 'Cardinal', 'IQ': 'Inquisitor',
       'WH': 'Windhawk', 'TR': 'Troubadour', 'SS': 'Shinkiro', 'NW': 'Night_Watch', 'SKE': 'Sky_Emperor', 'SOA': 'Soul_Ascetic',
       'HN': 'Hyper_Novice', 'SH': 'Spirit_Handler'}
ELE = {'수': 'Water', '풍': 'Wind', '지': 'Earth', '화': 'Fire', '무': 'Neutral', '독': 'Poison', '성': 'Holy', '암': 'Dark', '염': 'Ghost', '불사': 'Undead'}
STAT = {'STR': 'str', 'AGI': 'agi', 'VIT': 'vit', 'INT': 'int', 'DEX': 'dex', 'LUK': 'luk', 'POW': 'pow', 'STA': 'sta', 'WIS': 'wis',
        'SPL': 'spl', 'CON': 'con', 'CRT': 'crt'}
# stat term in % per point (Ragna-Promenade formulas, x100)
JP = {'DR_NOMERCY_CLAW': 1, 'DR_CRUEL_BITE': 1, 'DR_HUNGER': 1, 'DR_SHOOTING_FEATHER': 1, 'DR_LOW_FLIGHT': 1, 'DR_FLICKING_TONADO': 1,
      'DR_ICE_TOTEM': 2, 'DR_ICE_CLOUD': 2, 'KR_DOUBLE_SLASH': 1, 'KR_NASTY_SLASH': 1, 'KR_CLAW_WAVE': 1, 'KR_CHOP_CHOP': 1,
      'KR_SHARPEN_GUST': 1, 'KR_SHARPEN_HAIL': 1, 'KR_FEATHER_SPRINKLE': 1, 'KR_TYPHOON_WING': 1, 'KR_ICE_PILLAR': 2, 'KR_ICE_SPLASH': 4,
      'AT_PRIMAL_CLAW': 25, 'AT_FERAL_CLAW': 30, 'AT_ALPHA_CLAW': 35, 'AT_FRENZY_FANG': 45, 'AT_PINION_SHOT': 52, 'AT_QUILL_SPEAR': 35,
      'AT_TEMPEST_FLAP': 105}
# stat term applies only in the Truth state (JP): Druid / Karnos magic
TRUTH_ONLY = {'DR_ICE_TOTEM', 'DR_ICE_CLOUD', 'KR_ICE_SPLASH'}
ALT = {'격앙': 'enrage', '광기 1단계': 'madness', '광기': 'madness', '진리': 'truth', '얼음의 진리': 'truth', '바람의 진리': 'truth',
       '대지의 진리': 'truth'}


def sec(s):
    m = re.match(r'([\d.,]+)', s or '')
    return int(round(float(m.group(1).replace(',', '.')) * 1000)) if m else 0


out, report = {}, []
for a, v in NEW.items():
    f = os.path.join(cache, 'skill', f"{v['id']}.json")
    d = json.load(open(f, encoding='utf-8'))
    t = COLOR.sub('', d.get('description') or '')
    pre = a.split('_', 1)[0]
    rec = {'id': v['id'], 'aegis': a, 'name': v['name'], 'ko': v['ko'], 'job': JOB.get(pre), 'maxLv': d.get('maxLevel') or 1}
    if not t.strip():
        rec['noDesc'] = True
        report.append(f'{a}\tno description on Divine Pride')
        out[a] = rec
        continue
    m = re.search(r'계열\s*:\s*(\S+)', t)
    rec['kind'] = 'Passive' if m and '패시브' in m.group(1) else 'Active'
    m = re.search(r'타입\s*:\s*([^\n]+)', t)
    typ = m.group(1).strip() if m else ''
    rec['typeKo'] = typ
    if '물리' in typ:
        rec['type'] = 'Weapon'; rec['range'] = 'ranged' if '원거리' in typ else 'melee'
    elif '마법' in typ:
        rec['type'] = 'Magic'
    m = re.search(r'(불사|[수풍지화무독성암염])속성 마법', t)
    rec['ele'] = ELE[m.group(1)] if m else ('Weapon' if rec.get('type') == 'Weapon' else None)
    m = re.search(r'데미지를\s*(\d+)회', t)
    rec['hits'] = int(m.group(1)) if m else 1
    m = re.search(r'습득조건\s*:\s*([^\n]+)', t)
    if m:
        req = []
        for part in re.split(r',\s*', m.group(1).strip()):
            mm = re.match(r'(.+?)\s*(\d+)$', part.strip())
            if not mm:
                continue
            nm = mm.group(1).replace(' ', '')
            req.append([KO.get(nm) or nm, int(mm.group(2))])
            if nm not in KO:
                report.append(f'{a}\tprerequisite not resolved: {mm.group(1)}')
        rec['req'] = req
    if '[변신 : 맹수]' in t or '맹수 계열' in t:
        rec['form'] = 'Werewolf'
    elif '[변신 : 맹금]' in t:
        rec['form'] = 'Wereraptor'
    m = re.search(r'회복\s*:\s*AP\s*(\d+)', t)
    if m:
        rec['apGain'] = int(m.group(1))
    m = re.search(r'레벨 및 (STR|AGI|VIT|INT|DEX|LUK|POW|STA|WIS|SPL|CON|CRT)에 따라', t)
    if m:
        rec['stat'] = STAT[m.group(1)]
        if a in JP:
            rec['coef'], rec['coefSrc'] = JP[a], 'JP'
        else:
            rec['coef'] = 1 if pre in ('DR', 'KR') and rec.get('type') == 'Weapon' else 2 if pre in ('DR', 'KR') else 35 if pre == 'AT' else 5
            rec['coefSrc'] = 'est'
        if a in TRUTH_ONLY:
            rec['statOnlyIn'] = 'truth'
    rec['baseLvScale'] = '베이스 레벨' in t
    if re.search(r'진리의 효과를 받고 있을 경우,[^\n]*데미지는', t):     # Druid-line magic: BaseLv / stat part only in Truth
        rec['truthScale'] = True
    m = re.search(r'진리의 효과를 받고 있을 경우, 타격횟수는 (\d+)회', t)
    if m:
        rec['truthHits'] = int(m.group(1))
    if '에이펙스 페이즈' in t:
        tail = t.split('에이펙스 페이즈', 1)[1].split('_')[0]
        m = re.search(r'데미지 (\d+)% 증가', tail)
        if m:
            rec['apexDmg'] = int(m.group(1))
        m = re.search(r'타격횟수 (\d+)회로 증가', tail)
        if m:
            rec['apexHits'] = int(m.group(1))
    mh = {int(a): int(b) for a, b in re.findall(r'광기\((\d)단계\)\s*\n타격횟수 (\d+)회로 증가', t)}
    if mh:
        rec['madnessHits'] = mh
    # per-level ratio lines: "[Lv 1] : 1회당 ATK 800%/1600%(광기 1단계)"
    ratios, alt = {}, {}
    for lv, body in re.findall(r'\[Lv\s*(\d+)\]\s*:\s*([^\n]+)', t):
        m = re.search(r'(?:ATK|MATK)\s*([\d,]+)\s*(?:\+\s*\((.+?)\s*Lv\s*x\s*(\d+)\))?\s*%(?:\s*/\s*([\d,]+)%\(([^)]+)\))?', body)
        if m:
            ratios[int(lv)] = int(m.group(1).replace(',', ''))
            if m.group(2):                       # "+ (<skill> Lv x N)%": a learned skill adds to the ratio
                nm = m.group(2).replace(' ', '')
                rec['skillBonus'] = [KO.get(nm) or nm, int(m.group(3))]
                if nm not in KO:
                    report.append(f'{a}\tratio skill not resolved: {m.group(2)}')
            if m.group(4):
                lab = ALT.get(m.group(5).strip(), m.group(5).strip())
                alt.setdefault(lab, {})[int(lv)] = int(m.group(4).replace(',', ''))
    if ratios:
        rec['ratio'] = [ratios.get(i) for i in range(1, rec['maxLv'] + 1)]
        for lab, vals in alt.items():
            rec.setdefault('alt', {})[lab] = [vals.get(i) for i in range(1, rec['maxLv'] + 1)]
    elif rec.get('type'):
        report.append(f'{a}\tattack skill without a readable ratio')
    lt = d.get('levelTable') or []
    if lt:
        rec['varCast'] = [sec(x.get('variableCastTime')) for x in lt]
        rec['fixedCast'] = [sec(x.get('fixedCastTime')) for x in lt]
        rec['gcd'] = [sec(x.get('globalCooldown')) for x in lt]
        rec['cooldown'] = [sec(x.get('skillCooldown')) for x in lt]
    rec['desc'] = t.strip()
    out[a] = rec
MAN = json.load(open(os.path.join(here, 'kro_skill_manual.json'), encoding='utf-8'))
for a, m in MAN.items():
    if a in out:
        out[a].update(m)
        out[a].pop('noDesc', None)
json.dump(out, open(os.path.join(here, 'kro_skill_data.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
open(os.path.join(here, '..', '.cache', 'kro-skill-data-report.txt'), 'w', encoding='utf-8').write('\n'.join(report) + '\n')
att = [r for r in out.values() if r.get('type')]
print('skills', len(out), '| attack', len(att), 'with ratio', sum(1 for r in att if r.get('ratio')), '| JP coef',
      sum(1 for r in att if r.get('coefSrc') == 'JP'), '| no description', sum(1 for r in out.values() if r.get('noDesc')), '| report lines', len(report))
