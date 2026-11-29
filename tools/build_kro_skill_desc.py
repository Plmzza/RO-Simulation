"""Skill-window data for the kRO skills the server lacks: Thai description (data/skilldesc.json) and details
(data/skillinfo.json). Body text: tools/kro_skill_th_body.json (hand translation of the Divine Pride kRO text, GGT
wording); header and level lines are built / translated here from tools/kro_skill_data.json.
Run after build_skill_desc.py and build_skill_info.py.   usage: python build_kro_skill_desc.py <data dir>"""
import json
import os
import re
import sys

data = sys.argv[1]
here = os.path.dirname(os.path.abspath(__file__))
sk = json.load(open(os.path.join(here, 'kro_skill_data.json'), encoding='utf-8'))
body = json.load(open(os.path.join(here, 'kro_skill_th_body.json'), encoding='utf-8'))
names = {a: r['name'] for a, r in sk.items()}
P = lambda n: os.path.join(data, n)
desc, info = (json.load(open(P(n), encoding='utf-8')) for n in ('skilldesc.json', 'skillinfo.json'))
ko2en = {r['ko']: r['name'] for r in sk.values() if r.get('ko')}
SKILL_TH = {'어드밴스드 트랩': 'Advanced Trap', '그림자 춤': 'Shadow Dance', '독학-전투학': 'Self Study - Tactics', '쉴드 마스터리': 'Shield Mastery',
            '바이오닉스 마스터리': 'Bionics Mastery', '메이스&북 마스터리': 'Mace & Book Mastery', '피두스 아니무스': 'Fidus Animus',
            '부적 연마': 'Talisman Mastery', 'ABR 마스터리': 'ABR Mastery'}
ALT = {'격앙': 'Enrage', '강화': 'เสริมพลัง', '상위 정령': 'ภูตขั้นสูง', '정령': 'ภูต', '비고르': 'Vigor', '차오르기': 'Charge-up', '콤페텐티아': 'Competentia',
       '미스틱 심포니': 'Mystic Symphony', '얼음안개': 'หมอกน้ำแข็ง'}
R = [
    (r'(\d+)회당', r'ทุก ๆ \1 ครั้ง'),
    (r'\(광기 (\d)단계\)', r'(Madness ขั้น \1)'),
    (r'\((' + '|'.join(map(re.escape, ALT)) + r')\)', lambda m: f'({ALT[m.group(1)]})'),
    (r'\((.+?)\s*Lv\s*x\s*(\d+)\)', lambda m: f'(เลเวล {SKILL_TH.get(m.group(1).strip(), m.group(1).strip())} x {m.group(2)})'),
    (r'얼음안개 범위', 'ขอบเขตหมอกน้ำแข็ง'),
    (r'범위\s*:\s*마름모형\(반경 (\d+)셀\)', r'ขอบเขต: รูปข้าวหลามตัด (รัศมี \1 ช่อง)'),
    (r'범위\s*:\s*(\d+x\d+)셀', r'ขอบเขต: \1 ช่อง'),
    (r'지속시간\s*(\d+(?:\.\d+)?)초', r'ระยะเวลา \1 วินาที'),
    (r'(\d+)셀 후퇴', r'ถอยหลัง \1 ช่อง'),
    (r'사정거리\s*(\d+)셀', r'ระยะ \1 ช่อง'),
    (r'HP 흡수량\s*(\d+)%', r'ดูดซับ HP \1%'),
    (r'멸마의 불꽃 상태에서', 'ในสถานะ Third Exorcism Flame'),
    (r'각 크기의 적에게 주는 데미지 증가', 'เพิ่ม Damage ต่อศัตรูแต่ละขนาด'),
    (r'소형\s*:', 'เล็ก :'), (r'중형\s*:', 'กลาง :'), (r'대형\s*:', 'ใหญ่ :'),
    (r'적에게 받는 물리/마법 데미지\s*(\d+)%\s*감소', r'ลด Damage ทางกายภาพ/เวทมนตร์ที่ได้รับจากศัตรู \1%'),
    (r'공격속도 증가\(공격 후 딜레이 (\d+)% 감소\)', r'เพิ่มความเร็วในการโจมตี (ลด Delay หลังการโจมตี \1%)'),
    (r'근접 및 원거리 물리 데미지\s*(\d+)%\s*증가', r'เพิ่ม Damage ทางกายภาพระยะใกล้และระยะไกล \1%'),
    (r'원거리 물리 데미지\s*(\d+)%\s*증가', r'เพิ่ม Damage ทางกายภาพระยะไกล \1%'),
    (r'근접 물리 데미지\s*(\d+)%\s*증가', r'เพิ่ม Damage ทางกายภาพระยะใกล้ \1%'),
    (r'이동속도\s*\+\s*(\d+)%', r'ความเร็วในการเคลื่อนที่ + \1%'),
    (r'이동속도\s*(\d+)%\s*추가 증가', r'ความเร็วในการเคลื่อนที่เพิ่มขึ้นอีก \1%'),
    (r'MHP의\s*(\d+)%,\s*MSP의\s*(\d+)%\s*회복', r'ฟื้นฟู MaxHP \1% และ MaxSP \2%'),
    (r'MHP의\s*(\d+)%\s*회복', r'ฟื้นฟู MaxHP \1%'),
    (r'MSP\s*\+\s*(\d+)%', r'MaxSP + \1%'), (r'MHP\s*\+\s*(\d+)%', r'MaxHP + \1%'),
    (r'SP 자연 회복량\s*(\d+)%\s*증가', r'อัตราการฟื้นฟู SP ตามธรรมชาติเพิ่มขึ้น \1%'),
    (r'광기 획득 확률\s*(\d+)%', r'โอกาสได้รับ Madness \1%'),
    (r'소모 AP\s*:\s*최대\s*([\d.]+)초 마다\s*(\d+)소모', r'ใช้ AP : \2 ทุก ๆ วินาที สูงสุด \1 วินาที'),
    (r'적에게 받는 근접/?원거리 (?:데미지 )?물리 데미지\s*(\d+)%\s*감소', r'ลด Damage ทางกายภาพระยะใกล้/ไกลที่ได้รับจากศัตรู \1%'),
    (r'적에게 받는 근접', 'ลด Damage ทางกายภาพระยะใกล้'), (r'원거리 데미지 물리 데미지\s*(\d+)%\s*감소', r'/ไกลที่ได้รับ \1%'),
    (r'최대\s*(\d+)개체 적중', r'โจมตีได้สูงสุด \1 ตัว'),
    (r'수, 풍, 지속성 마법 데미지\s*(\d+)%\s*증가', r'เพิ่ม Damage ทางเวทมนตร์ธาตุ Water, Wind และ Earth \1%'),
    (r'수, 풍, 지속성 내성\s*(\d+)%\s*감소', r'ความต้านทานธาตุ Water, Wind และ Earth ลดลง \1%'),
    (r'명중 물리 데미지 및 크리티컬 데미지\s*(\d+)%', r'HIT Damage ทางกายภาพและ Critical Damage \1%'),
    (r'명중 물리 데미지\s*(\d+)%\s*증가', r'เพิ่ม HIT Damage ทางกายภาพ \1%'),
    (r'(\d+)회 확률\s*(\d+)%', r'โอกาส \1 ครั้ง \2%'),
    (r'맹수 계열 스킬 사용 가능', 'ใช้สกิลสาย Werewolf ได้'), (r'맹금 계열 스킬 사용 가능', 'ใช้สกิลสาย Wereraptor ได้'),
    (r'\[(.+?)\]\((\S+)속성\) 발동', lambda m: f'ร่าย [{ko2en.get(m.group(1), m.group(1))}] (ธาตุ {ELEKO.get(m.group(2), m.group(2))})'),
    (r'넉\s*백거리\s*(\d+)셀', r'ระยะผลักถอย \1 ช่อง'),
    (r'신기루\s*(\d+)체 설치', r'วางร่างแยก \1 ตัว'),
    (r'마법 데미지', 'Damage ทางเวทมนตร์'),
    (r'(\d+x\d+)셀', r'\1 ช่อง'),
]
ELEKO = {'화': 'Fire', '수': 'Water', '풍': 'Wind', '지': 'Earth', '독': 'Poison'}
TYPE = {'근접 물리': 'กายภาพระยะใกล้', '원거리 물리': 'กายภาพระยะไกล', '마법': 'เวทมนตร์', '버프': 'บัฟ', '디버프': 'ดีบัฟ', '패시브': 'Passive'}
TARGET = {'대상 1체': 'เป้าหมาย 1 ตัว', '즉시 시전': 'ร่ายทันที', '지정 셀': 'ช่องที่กำหนด', '자신': 'ตนเอง', '파티원': 'สมาชิกปาร์ตี้'}


def tr(s):
    for p, r in R:
        s = re.sub(p, r, s)
    s = re.sub(r'\[(불|물|바람|땅|독)?\s*([가-힣]+)\]', lambda m: f'[{ko2en.get(m.group(2), m.group(2))}]', s)
    return s


left = set()
n = 0
for a, r in sk.items():
    t = r.get('desc') or ''
    if not t and a not in body:
        continue
    m = re.search(r'대상\s*:\s*([^\n]+)', t)
    tgt = TARGET.get(m.group(1).strip(), m.group(1).strip()) if m else None
    out = [f"MAX Lv : {r['maxLv']}"]
    req = [f'{names.get(x, x)} {lv}' for x, lv in (r.get('req') or []) if isinstance(x, str)]
    if req:
        out.append(f"^777777เงื่อนไข : {', '.join(req)}^000000")
    out.append(f"ประเภท : ^993300{'Passive' if r.get('kind') == 'Passive' else 'Active'}^000000")
    if r.get('typeKo'):
        out.append(f"Type : ^777777{TYPE.get(r['typeKo'], tr(r['typeKo']))}^000000")
    if tgt:
        out.append(f'เป้าหมาย : ^777777{tgt}^000000')
    if r.get('apGain'):
        out.append(f"ฟื้นฟู : ^0054FFAP {r['apGain']}^000000")
    out.append('รายละเอียด : ^777777' + body.get(a, '').strip() + '^000000')
    lv_lines, cur = [], None                # "[Lv n] : ..." plus the lines under it until the next level
    for ln in t.split('\n'):
        if re.match(r'\s*\[Lv\s*\d+\]', ln):
            cur = ln.strip(); lv_lines.append(cur)
        elif cur is not None and ln.strip() and (ln[:1].isspace() or ln.strip()[:1] in '(/'):
            lv_lines[-1] += '\n  ' + ln.strip()
        else:
            cur = None
    if lv_lines:
        out.append('')
    for l in lv_lines:
        mm = re.match(r'\[Lv\s*(\d+)\]\s*:\s*(.*)', l, re.S)
        txt = tr(re.sub(r'\s*\n\s+', ' ', mm.group(2).strip()))
        txt = re.sub(r'\s*/\s*', ' / ', txt)
        if re.search('[가-힣]', txt):
            left.add(re.sub(r'\d+', 'N', txt))
        out.append(f'[Lv {mm.group(1)}] : ^777777{txt}^000000')
    if a not in body:
        left.add('(no Thai body) ' + a)
    if r.get('coefSrc') == 'est' or a in ('AT_GLACIER_NOVA', 'KR_GROUND_BLOOM'):
        out.append('^999999(sim: ส่วนที่เพิ่มตาม Base Lv./สเตตัสเป็นค่าประมาณ)^000000')
    desc[a] = '\n'.join(out)
    rec = {'id': r['id'], 'name': r['name'], 'maxLv': r['maxLv'], 'type': r.get('type'),
           'target': 'Passive' if r.get('kind') == 'Passive' else ('Attack' if r.get('type') else 'Self')}
    if r.get('type'):
        rec.update({'range': 1 if r.get('range') == 'melee' else 9, 'hits': r.get('hits', 1), 'ele': r.get('ele') or 'Weapon'})
    for k_src, k in (('varCast', 'cast'), ('fixedCast', 'fixedCast'), ('gcd', 'delay'), ('cooldown', 'cooldown')):
        v = r.get(k_src)
        if v and any(v):
            rec[k] = v[0] if len(set(v)) == 1 else v
    info[a] = rec
    n += 1
# skill icons: Divine Pride images (.cache/divine-pride/skill-icon, fetched by .cache/dp_skill_icons.py) -> sim/icons/s
import shutil
icon_src = os.path.join(here, '..', '.cache', 'divine-pride', 'skill-icon')
icon_dst = os.path.join(here, '..', 'sim', 'icons', 's')
if os.path.isdir(icon_src):
    for a in sk:
        f = os.path.join(icon_src, a + '.png')
        if os.path.exists(f) and not os.path.exists(os.path.join(icon_dst, a + '.png')):
            shutil.copy(f, icon_dst)
for nm, obj in (('skilldesc.json', desc), ('skillinfo.json', info)):
    json.dump(obj, open(P(nm), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('skills', n, '| Korean left:', len(left))
for x in sorted(left):
    print('  ', x)
