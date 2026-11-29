"""Thai descriptions (GGT official wording) for the items that only the user's item list has (tools/ext_new_items.json).

The list's English descriptions follow a small set of iRO/kRO sentence patterns; each pattern is rewritten with the
phrasing the GGT client uses for the same effect (taken from System/items_all.json). Skill, item and job names stay in
English, as GGT does. Lines no rule fits (flavour text, one-off sentences) come from tools/ext_desc_th_manual.json
(English line -> Thai). Output: tools/ext_desc_th.json {id: [lines]} and a report of lines still in English.

Also used for tools/extra_items.json (server-only items whose text came from the same list): -> tools/extra_desc_th.json.

usage: python ext_desc_th.py <ext_new_items.json|extra_items.json> <manual.json> <out.json> <report.txt>
"""
import json
import re
import sys

src, manual_p, out_p, rep_p = sys.argv[1:5]
items = json.load(open(src, encoding='utf-8'))['items']
try:
    MANUAL = json.load(open(manual_p, encoding='utf-8'))
except FileNotFoundError:
    MANUAL = {}

N = r'(-?\d+(?:\.\d+)?)'
ELEM = r'(?:Neutral|Water|Earth|Fire|Wind|Poison|Holy|Shadow|Dark|Ghost|Undead)'
ELIST = rf'({ELEM}(?:(?:\s*,\s*and\s+|\s*,\s*|\s+and\s+|\s*/\s*|\s+or\s+){ELEM})*)'
RACE = {'formless': 'Formless', 'undead': 'Undead', 'brute': 'Brute', 'plant': 'Plant', 'insect': 'Insect', 'fish': 'Fish',
        'demon': 'Demon', 'demi-human': 'Demi-Human', 'demihuman': 'Demi-Human', 'angel': 'Angel', 'dragon': 'Dragon'}
SIZE = {'small': 'ขนาดเล็ก', 'medium': 'ขนาดกลาง', 'large': 'ขนาดใหญ่'}


def elist(s):
    parts = re.split(r'\s*,\s*and\s+|\s*,\s*|\s+and\s+|\s*/\s*|\s+or\s+', s)
    parts = ['Dark' if p.lower() == 'shadow' else p.capitalize() for p in parts if p]
    return parts[0] if len(parts) == 1 else ', '.join(parts[:-1]) + ' และ ' + parts[-1]


def names(s):
    """'A, B and C' / 'A or B' -> Thai list joiners."""
    s = re.sub(r'\bthe (weapon|armor|headgear|garment|shoes|shield)\b', lambda m: m.group(1).capitalize(), s)
    s = re.sub(r'^the (?=[A-Z])|(?<=, )the (?=[A-Z])|(?<= or )the (?=[A-Z])|(?<= and )the (?=[A-Z])', '', s)
    s = re.sub(r',?\s+and\s+', ' และ ', s)
    s = re.sub(r',?\s+or\s+', ' หรือ ', s)
    return s


ADD = r'(?:(?:by\s+)?(?:an\s+)?additional(?:ly)?\s+)?'
R = []          # (compiled regex, replacement function or string)


def rule(p, r, flags=re.I):
    R.append((re.compile(p, flags), r))


def more(m, i=1):
    """'additional' in the match -> GGT 'ขึ้นอีก' before the number"""
    return 'ขึ้นอีก ' if re.search(r'additional', m.group(0), re.I) else ''


# --- headers / item info ------------------------------------------------------------------------------------------
rule(r'^(?:Class|Type)\s*:\s*(.+?)\s+(?:Defense|DEF)\s*:\s*' + N + r'\s*$', lambda m: f'ประเภท : {m.group(1)}  พลังป้องกัน : {m.group(2)}')
rule(r'^(?:Class|Type)\s*:\s*(.+?)\s+(?:Attack|ATK)\s*:\s*' + N + r'\s*$', lambda m: f'ประเภท : {m.group(1)} พลังโจมตี : {m.group(2)}')
rule(r'^(?:Class|Type)\s*:\s*(.+?)\s*$', lambda m: f'ประเภท : {m.group(1)}')
rule(r'^Location\s*:\s*(.+?)\s+Weight\s*:\s*' + N + r'\s*$', lambda m: f'ตำแหน่ง : {m.group(1)} น้ำหนัก : {m.group(2)}')
rule(r'^Location\s*:\s*(.+?)\s*$', lambda m: f'ตำแหน่ง : {m.group(1)}')
rule(r'^Weight\s*:\s*' + N + r'\s*(?:Element|Property)\s*:\s*(\w+)\s*$', lambda m: f'น้ำหนัก : {m.group(1)} ธาตุ : {m.group(2)}')
rule(r'^Weight\s*:\s*' + N + r'\s*$', lambda m: f'น้ำหนัก : {m.group(1)}')
rule(r'^Attack\s*:\s*' + N + r'\s*$', lambda m: f'พลังโจมตี : {m.group(1)}')
rule(r'^(?:Defense|DEF)\s*:\s*' + N + r'\s*$', lambda m: f'พลังป้องกัน : {m.group(1)}')
rule(r'^Weapon Level\s*:\s*' + N + r'\s*$', lambda m: f'เลเวลอาวุธ : {m.group(1)}')
rule(r'^Armor Level\s*:\s*' + N + r'\s*$', lambda m: f'เลเวล Armor : {m.group(1)}')
rule(r'^Required (?:Base )?Level\s*:\s*' + N + r'\s*$', lambda m: f'เลเวลที่ต้องการ : {m.group(1)}')
rule(r'^(?:Jobs?|Equip(?:pable)?(?: Jobs?)?|Usable (?:by|Jobs))\s*:\s*All (?:Jobs|Classes)(?: except Novice)?\s*$', 'อาชีพที่ใส่ได้ : ทุกอาชีพ')
rule(r'^(?:Jobs?|Equippable(?: Jobs?| By)?)\s*:\s*(.+?)\s*$', lambda m: f'อาชีพที่ใส่ได้ : {names(m.group(1))}')
rule(r'^(?:Compound(?:s|ed)? on|Equipped on|Equip|Compound Position|Slot)\s*:\s*(.+?)\s*$', lambda m: f'ตำแหน่งที่ใส่ได้ : {m.group(1)}')
rule(r'^Element\s*:\s*(\w+)\s*$', lambda m: f'ธาตุ : {m.group(1)}')
rule(r'^\[?(?:Additional )?(?:Bonus(?:es)?|Options?|Effects?) by Grade\]?$', '[Option เพิ่มเติมตาม Grade]')
rule(r'^\[(?:Additional )?Grade (?:Bonus(?:es)?|Options?|Effects?)\]$', '[Option เพิ่มเติมตาม Grade]')
rule(r'^\[Additional (?:Effects?|Options?) by Grade\]$', '[Option เพิ่มเติมตาม Grade]')
rule(r'^\[Grade Bonus Effects\]$', '[Option เพิ่มเติมตาม Grade]')
rule(r'^\[(?:Bonus|Options?) by grade of (?:the )?(\w+)\]$', lambda m: f'[Option เพิ่มเติมตาม Grade ของ {m.group(1).capitalize()}]')
rule(r"^(?:Can't|Cannot) be refined by normal means\.?$", 'ไม่สามารถอัพเกรดทั่วไปได้')
rule(r'^Random options can be (?:applied|enchanted|granted) (?:using|with) ' + N + r' Shadow Essences?\.?$', lambda m: f'สามารถใส่ Random Option ได้โดยใช้ Shadow Essence {m.group(1)} ชิ้น')
rule(r'Every ' + N + r' base levels?,? (.+?) \(up to (?:base )?level ' + N + r'\)', lambda m: f'ทุก ๆ Base Lv. {m.group(1)}, {m.group(2)} (ใช้งานสูงสุดถึง Lv. {m.group(3)})')
rule(r'^\[additional effects?\]$', '[เอฟเฟกต์เพิ่มเติม]')
rule(r'^(?:Can\'?t|Cannot) be destroyed\.?$|^Indestructible\.?$|^Unbreakable\.?$', 'ไม่สามารถทำลายได้')
rule(r'^(?:Can\'?t|Cannot) be refined\.?$', 'ไม่สามารถอัพเกรดได้')
rule(r'^\[Refinable\]$', '[สามารถอัพเกรดได้]')
rule(r'^(?:Can\'?t|Cannot) be traded\.?$|^Untradable\.?$|^This item cannot be traded(?: with other players)?\.?$', 'ไอเท็มนี้ไม่สามารถแลกเปลี่ยนกับผู้เล่นคนอื่นได้')
rule(r'^(?:Random options can be enchanted with|Can (?:be granted|receive) random options using|Can be enchanted with random options using) ' + N + r' Shadow Essences?\.?$',
     lambda m: f'สามารถใส่ Random Option ได้โดยใช้ Shadow Essence {m.group(1)} ชิ้น')

rule(r'\(the user must have learned (.+?) at (?:level|Lv\.?) ?' + N + r' or higher for auto-?casting\)', lambda m: f'(ต้องเรียนรู้สกิล {m.group(1)} Lv.{m.group(2)} ขึ้นไป)')
rule(r'\((.+?) is centered on the (?:user|caster)\)', lambda m: f'(สกิล {m.group(1)} จะทำงานโดยมีผู้ใช้เป็นศูนย์กลาง)')
rule(r'\(This effect is applied when (.+?) is equipped on the left hand\.?\)', lambda m: f'(เอฟเฟกต์นี้จะทำงานเมื่อสวมใส่ {m.group(1)} ที่มือซ้าย)')
rule(r'\bon the left hand\b', 'ที่มือซ้าย')
rule(r'\bone of the following\b', 'อย่างใดอย่างหนึ่งต่อไปนี้')

# --- grade tags ------------------------------------------------------------------------------------------------------
rule(r'\[([DCBA]) Grade\]', lambda m: f'[Grade {m.group(1)}]')
rule(r'^If Grade ([DCBA])\s*:\s*', lambda m: f'[Grade {m.group(1)}] ')
rule(r'\bGrade ([DCBA]) or (?:higher|above)\b', lambda m: f'Grade {m.group(1)} ขึ้นไป')

# --- conditions ------------------------------------------------------------------------------------------------------
rule(r'If (?:the )?refine (?:rate|level) of (?:the )?(.+?) is \+?' + N + r' or higher', lambda m: f'เมื่ออัพเกรด {m.group(1)} ถึงขั้น {m.group(2)}')
rule(r'If (?:the )?refine (?:rate|level) is \+?' + N + r'(?= *,)', lambda m: f'เมื่ออัพเกรดถึงขั้น {m.group(1)}')
rule(r'if (?:the )?grade of (?:the )?(weapon|armor|headgear|garment|shoes|shield|accessory) is ([DCBA]) or higher', lambda m: f'เมื่อ {m.group(1).capitalize()} เป็น Grade {m.group(2)} ขึ้นไป')
rule(r'(?:For )?every ' + N + r' refine (?:rates?|levels?) of (?:the )?(weapon|armor|headgear|garment|shoes|shield)\s*,?', lambda m: f'ทุก ๆ การอัพเกรด {m.group(2).capitalize()} {m.group(1)} ขั้น,')
rule(r'(?:When|If) (?:the )?total refine (?:rate|level) of (?:the )?set is ' + N + r' or higher', lambda m: f'เมื่อค่าอัพเกรดรวมของเซ็ตตั้งแต่ {m.group(1)} ขึ้นไป')
rule(r'(?:For )?every ' + N + r' (?:sum of refine rates?|combined refine levels?|total refine levels?)\s*,?', lambda m: f'ทุก ๆ ค่าอัพเกรดรวม {m.group(1)} ขั้น,')
rule(r'(?:For )?every ' + N + r' base (STR|AGI|VIT|INT|DEX|LUK|POW|STA|WIS|SPL|CON|CRT)\s*,?', lambda m: f'ทุก ๆ ค่า {m.group(2).upper()} พื้นฐาน {m.group(1)},')
rule(r'(.+?) per ' + N + r' base levels? \(up to (?:base )?level ' + N + r'\)', lambda m: f'ทุก ๆ Base Lv. {m.group(2)}, {m.group(1)} (ใช้งานสูงสุดถึง Lv. {m.group(3)})')
rule(r'^Random options can be granted with (?:Frontier essences|(\w+) shadow essences?)\.?$', lambda m: 'สามารถใส่ Random Option ได้ด้วย Frontier Essence' if not m.group(1) else f'สามารถใส่ Random Option ได้โดยใช้ Shadow Essence {dict(one=1,two=2,three=3).get(m.group(1).lower(), m.group(1))} ชิ้น')
rule(r'increases (?:the )?SP consumption of (?:all )?skills by ' + N + '%', lambda m: f'ใช้ SP ในการใช้สกิลเพิ่มขึ้น {m.group(1)}%')
rule(r'increases variable cast(?:ing)? time by ' + N + '%', lambda m: f'เพิ่มระยะเวลาร่ายแบบแปรผัน {m.group(1)}%')
rule(r'reduces variable cast(?:ing)? time and global cool ?(?:down|time) by ' + N + '%', lambda m: f'ลดระยะเวลาร่ายแบบแปรผันและ Global Cooldown {m.group(1)}%')
rule(r'increases (.+?) damage by (additional )?percentage equal to (?:(\d+) times )?the sum of refine (?:rates?|levels?)(?: of (?:the )?set)?',
     lambda m: f'เพิ่ม Damage สกิล {names(m.group(1))}{" ขึ้นอีก" if m.group(2) else ""} % เท่ากับ{(m.group(3) + " เท่าของ") if m.group(3) else ""}ค่าอัพเกรดรวมของเซ็ต')
rule(r'increases (.+?) damage by \(the sum of refine rates?\)%', lambda m: f'เพิ่ม Damage สกิล {names(m.group(1))} (ค่าอัพเกรดรวม)%')
rule(r'(?:For )?Every (?:' + N + r' )?levels? of (.+?) (?:user |you )?learned\s*,?', lambda m: f'ทุก ๆ {(m.group(1) + " ") if m.group(1) else ""}เลเวลของสกิล {m.group(2)} ที่เรียนรู้,')
rule(r'increases (.+?) damage by (?:a )?percentage equal to (?:the )?refine (?:rate|level) of (?:the )?compounded (?:weapon|equipment)',
     lambda m: f'เพิ่ม Damage สกิล {names(m.group(1))} % เท่ากับค่าอัพเกรดของอาวุธที่ใส่')
rule(r'by (?:a )?percentage equal to (?:the )?refine (?:rate|level) of (?:the )?compounded (?:weapon|equipment)', '% เท่ากับค่าอัพเกรดของอุปกรณ์ที่ใส่')
rule(r'If grade of (?:the )?compounded (?:weapon|equipment) is ([DCBA]) or higher', lambda m: f'เมื่ออุปกรณ์ที่ใส่เป็น Grade {m.group(1)} ขึ้นไป')
rule(r'If level of (?:the )?compounded (?:weapon|equipment) is ' + N + r' and the weapon type is (.+?)(?=,\s*(?:[A-Z]|$)|$)',
     lambda m: f'เมื่อใส่ในอาวุธเลเวล {m.group(1)} ประเภท {names(m.group(2).replace("firearms", "ปืน").title().replace("ปืน", "ปืน"))}')
rule(r'If level of (?:the )?compounded equipment is ' + N, lambda m: f'เมื่อใส่ในอุปกรณ์เลเวล {m.group(1)}')
rule(r'^If grade ([DCBA]) or higher', lambda m: f'เมื่อ Grade {m.group(1)} ขึ้นไป')
rule(r'If (?:the )?refine (?:rate|level) is ' + N + r' or (?:lower|less)', lambda m: f'เมื่ออัพเกรดไม่เกินขั้น {m.group(1)}')
rule(r'increases damage taken from ' + ELIST + r' (?:property|element)(?: attacks?)? by ' + N + '%', lambda m: f'ได้รับ Damage จากธาตุ {elist(m.group(1))} เพิ่มขึ้น {m.group(2)}%')
rule(r'reduces damage taken from (?!' + ELEM + r'\b)(.+?) by ' + N + r'%(\s*\((?:except|excluding) players?\))?', lambda m: f'ลด Damage ที่ได้รับจาก{target_th(m.group(1))} {m.group(2)}%' + (' (ยกเว้น Player)' if m.group(3) else ''))
rule(r'increases (HP|SP) recovery rate by ' + N + '%', lambda m: f'เพิ่มอัตราการฟื้นฟู {m.group(1)} {m.group(2)}%')
rule(r'if (?:the )?grade of (?!enchanted|compounded|each)(.+?) is ([DCBA]) or higher', lambda m: f'เมื่อ {names(m.group(1))} เป็น Grade {m.group(2)} ขึ้นไป')
rule(r'enables? (?:you )?to use (.+?) (?:level|Lv\.?) ?' + N, lambda m: f'สามารถใช้สกิล {m.group(1)} Lv.{m.group(2)} ได้')
rule(r'When refined to \+?' + N + r' or higher', lambda m: f'เมื่ออัพเกรดตั้งแต่ {m.group(1)} ขึ้นไป')
rule(r'increases (?:the )?(?:skill )?cool ?(?:down|time) of (.+?) by ' + N + r' ?(?:seconds?|sec)', lambda m: f'เพิ่ม Cooldown สกิล {names(m.group(1))} {m.group(2)} วินาที')
rule(r'when using (.+?), auto-?cast (.+?) at the maximum level the user has learned(?: \(the user must have learned .+? at level ' + N + r' or higher for auto-casting\))?',
     lambda m: f'เมื่อใช้สกิล {names(m.group(1))} จะร่ายสกิล {m.group(2)} ตามเลเวลสูงสุดที่เรียนรู้โดยอัตโนมัติ' + (f' (ต้องเรียนรู้สกิล {m.group(2)} Lv.{m.group(3)} ขึ้นไป)' if m.group(3) else ''))
rule(r'when using (.+?), (?:has an? )?' + N + r'% chance to auto-?cast (.+?) (?:level|Lv\.?) ?' + N, lambda m: f'เมื่อใช้สกิล {names(m.group(1))} มีโอกาส {m.group(2)}% ที่จะร่ายสกิล {m.group(3)} Lv.{m.group(4)} โดยอัตโนมัติ')
rule(r'when using (.+?), auto-?cast (.+?) (?:level|Lv\.?) ?' + N + r'(?: \(auto-?cast when .+? is learned at level ' + N + r' or higher\))?',
     lambda m: f'เมื่อใช้สกิล {names(m.group(1))} จะร่ายสกิล {m.group(2)} Lv.{m.group(3)} โดยอัตโนมัติ' + (f' (ทำงานเมื่อเรียนรู้สกิล {m.group(2)} Lv.{m.group(4)} ขึ้นไป)' if m.group(4) else ''))
rule(r'when dealing (?:normal )?(melee |ranged )?(physical|magical) (?:damage|attacks?), has an? ' + N + r'% chance to auto-?cast (.+?) (?:level|Lv\.?) ?' + N,
     lambda m: f'เมื่อโจมตีทาง{"กายภาพ" if m.group(2).startswith("p") else "เวทมนตร์"}{"ระยะใกล้" if m.group(1) and "melee" in m.group(1) else ""} มีโอกาส {m.group(3)}% ที่จะร่ายสกิล {m.group(4)} Lv.{m.group(5)} โดยอัตโนมัติ')
REF_AT = r'(?:If (?:the )?refine(?: rate| level)? is\s*\+?' + N + r' or higher|At (?:refine level|refine|\+)\s*\+?' + N + r'(?: refine)?|If refined to \+?' + N + r' or higher)'
rule(REF_AT + r'\s*:?', lambda m: f'เมื่ออัพเกรดถึงขั้น {next(g for g in m.groups() if g)},')
rule(r'If the weapon is refined to \+?' + N + r' or higher', lambda m: f'เมื่ออัพเกรด Weapon ตั้งแต่ {m.group(1)} ขึ้นไป')
rule(r'(?:For )?(?:Every|Per|each) ' + N + r' refines?(?: rates?| levels?)?(?: of (?:the )?weapon)?\s*[:,]?', lambda m: f'ทุก ๆ การอัพเกรด {m.group(1)} ขั้น,')
rule(r'(?:For )?Every (?:refine rate|refine level) of (?:the )?(weapon|armor|garment|shoes|headgear)\s*:?',
     lambda m: f'ทุก ๆ การอัพเกรด {m.group(1).capitalize()} 1 ขั้น,')
rule(r'(?:For )?(?:Every|Per) refine (?:rate|level)\s*:?', 'ทุก ๆ การอัพเกรด 1 ขั้น,')
rule(r'if the (?:sum|total) of (?:the )?refine (?:rates?|levels?)(?: of (.+?))? is ' + N + r' or higher',
     lambda m: (f'เมื่อขั้นอัพเกรดของ {names(m.group(1))} รวมกันตั้งแต่ {m.group(2)} ขึ้นไป' if m.group(1) else f'เมื่อค่าอัพเกรดรวมกันตั้งแต่ {m.group(2)} ขึ้นไป'))
rule(r'(?:and )?if the combined refine level is ' + N + r' or higher', lambda m: f'เมื่อค่าอัพเกรดรวมกันตั้งแต่ {m.group(1)} ขึ้นไป')
rule(r'(?:and )?(?:the )?grade of each is ([DCBA]) or higher|(?:and )?each is Grade ([DCBA]) (?:or higher|ขึ้นไป)|(?:and )?both are Grade ([DCBA]) (?:or (?:higher|above)|ขึ้นไป)',
     lambda m: f'และแต่ละชิ้นเป็น Grade {next(g for g in m.groups() if g)} ขึ้นไป')
rule(r'if (?:the )?grade (?:of (?:the )?(?:item|weapon|equipment) )?is ([DCBA]) or higher', lambda m: f'เมื่อ Grade {m.group(1)} ขึ้นไป')
rule(r'if (?:the )?grade of each (.+?) is ([DCBA]) or higher', lambda m: f'เมื่อ {names(m.group(1))} แต่ละชิ้นเป็น Grade {m.group(2)} ขึ้นไป')
rule(r'If grade of enchanted equipment is ([DCBA]) or higher', lambda m: f'เมื่อ Grade ของอุปกรณ์ที่ Enchant เป็น {m.group(1)} ขึ้นไป')
rule(r"If (?:the user's )?base level is " + N + r' or higher', lambda m: f'เมื่อ Base Lv.{m.group(1)} ขึ้นไป')
rule(r'If (?:the user\'s )?base level is (?:below|lower than|less than) ' + N, lambda m: f'เมื่อ Base Lv. ต่ำกว่า {m.group(1)}')
rule(r'If (?:the )?(?:base|pure) (STR|AGI|VIT|INT|DEX|LUK|POW|STA|WIS|SPL|CON|CRT) is ' + N + r' or higher',
     lambda m: f'เมื่อค่า {m.group(1).upper()} พื้นฐานตั้งแต่ {m.group(2)} ขึ้นไป')
rule(r'\s*(?:\band |\bif )?([^,]+?) is learned (?:at|to) (?:level|Lv\.?) ?' + N + r' or higher', lambda m: f' และเรียนรู้สกิล {m.group(1)} Lv.{m.group(2)} ขึ้นไป')
rule(r'\s*(?:\band |\bif )?(?:you have )?learned ([^,]+?) (?:at )?(?:level|Lv\.?) ?' + N + r'(?: or higher)?', lambda m: f'และเรียนรู้สกิล {m.group(1)} Lv.{m.group(2)} ขึ้นไป')
rule(r'If level of compounded weapon is ' + N, lambda m: f'เมื่อใส่ในอาวุธเลเวล {m.group(1)}')
rule(r'(?i:When equipped (?:together )?with )(.+?)(?=,\s*(?:[a-z]|เพิ่ม|ลด|เมื่อ)|,?\s*$)', lambda m: f'เมื่อสวมใส่ร่วมกับ {names(m.group(1))}', 0)
rule(r'when (?:using|casting) ([^,]+?), auto-?casts? ([^,]+?) (?:level|Lv\.?) ?' + N + r'(?: \(([^)]*)\))?',
     lambda m: f'เมื่อใช้สกิล {m.group(1)} จะร่ายสกิล {m.group(2)} Lv.{m.group(3)} โดยอัตโนมัติ' + (f' ({m.group(4)})' if m.group(4) else ''))
rule(r"(?:Can't|Cannot) be destroyed", 'ไม่สามารถทำลายได้')
rule(r'using (.+?) grants? an? additional effects? for ' + N + r' seconds?',
     lambda m: f'เมื่อใช้สกิล {m.group(1)} จะได้รับเอฟเฟกต์เพิ่มเติมเป็นเวลา {m.group(2)} วินาที')
rule(r'When (?:using|casting) (.+?),? (?:grants?|gains?|activates?) (?:the )?(?:following )?(?:additional )?effects? for ' + N + r' seconds?',
     lambda m: f'เมื่อใช้สกิล {m.group(1)} จะได้รับเอฟเฟกต์เพิ่มเติมเป็นเวลา {m.group(2)} วินาที')

TK = r'(physical\s*/\s*magic(?:al)?|physical|magic(?:al)?)'
TKTH = lambda k: 'ทางกายภาพ/เวทมนตร์' if '/' in k else ('ทางกายภาพ' if k.lower().startswith('phys') else 'ทางเวทมนตร์')


def target_th(t):
    t = t.strip()
    t = re.sub(r'^(?:enemies|monsters) of all elements?|^all (?:property|element(?:al)?) (?:enemies|monsters)', 'ศัตรูทุกธาตุ', t, flags=re.I)
    t = re.sub(r'^(?:enemies|monsters) of all sizes?|^all sizes? (?:enemies|monsters)', 'ศัตรูทุกขนาด', t, flags=re.I)
    t = re.sub(r'^(?:enemies|monsters) of all races?|^monsters of all races|^all races? (?:enemies|monsters)', 'ศัตรูทุกเผ่า', t, flags=re.I)
    t = re.sub(r'^all (?:property|element) and all sizes? (?:enemies|monsters)', 'ศัตรูทุกธาตุและทุกขนาด', t, flags=re.I)
    t = re.sub(r'^all race (?:monsters|enemies)', 'ศัตรูทุกเผ่า', t, flags=re.I)
    t = re.sub(r'^normal(?: type)? (?:enemies|monsters)$', 'มอนสเตอร์ประเภท Normal', t, flags=re.I)
    t = re.sub(r'^boss(?: type)? (?:enemies|monsters)$', 'มอนสเตอร์ประเภท Boss', t, flags=re.I)
    t = re.sub(r'^all sizes? and all (?:property|element) (?:enemies|monsters)', 'ศัตรูทุกขนาดและทุกธาตุ', t, flags=re.I)
    t = re.sub(r'^normal(?: type)? (?:enemies|monsters) and boss(?: type)? (?:enemies|monsters)', 'มอนสเตอร์ประเภท Normal และ Boss', t, flags=re.I)
    t = re.sub(r'^normal and boss (?:enemies|monsters)', 'มอนสเตอร์ประเภท Normal และ Boss', t, flags=re.I)
    t = re.sub(r'\b' + ELIST + r' (?:property|element) (?:enemies|monsters)', lambda m: 'ศัตรูธาตุ ' + elist(m.group(1)), t, flags=re.I)
    t = re.sub(r'\b(\w[\w-]*(?:(?:, | and | or )\w[\w-]*)*) race (?:monsters|enemies)',
               lambda m: 'มอนสเตอร์เผ่า ' + names(', '.join(RACE.get(x.lower(), x.capitalize()) for x in re.split(r', | and | or ', m.group(1)))), t, flags=re.I)
    t = re.sub(r'\b((?:small|medium|large)(?:(?:, | and | or )(?:small|medium|large))*) size (?:enemies|monsters)',
               lambda m: 'ศัตรู' + 'และ'.join(SIZE[x.lower()] for x in re.split(r', | and | or ', m.group(1))), t, flags=re.I)
    t = re.sub(r',?\s+and\s+', ' และ ', t)
    return t


rule(r'reduces ' + TK + r' damage taken from (.+?) by ' + N + r'%(\s*\((?:except|excluding) players?\))?',
     lambda m: f'ลด Damage {TKTH(m.group(1))}ที่ได้รับจาก{target_th(m.group(2))} {m.group(3)}%' + (' (ยกเว้น Player)' if m.group(4) else ''))

# --- damage modifiers ------------------------------------------------------------------------------------------------
RNG = [(r'melee\s*(?:and|/)\s*(?:long[- ])?ranged?', 'ระยะใกล้/ไกล'), (r'(?:long[- ])?ranged?', 'ระยะไกล'), (r'melee|short[- ]ranged?', 'ระยะใกล้')]
for p, th in RNG:
    rule(r'increases ' + ADD + r'(?:' + p + r') physical damage (?:by )?' + ADD + N + '%',
         lambda m, th=th: f'เพิ่ม Damage ทางกายภาพ{th}{"ขึ้นอีก" if re.search("additional", m.group(0), re.I) else ""} {m.group(1)}%')
    rule(r'(?:additional\s+)?(?:' + p + r') physical damage\s*\+\s*' + N + '%',
         lambda m, th=th: f'เพิ่ม Damage ทางกายภาพ{th}{"ขึ้นอีก" if re.search("additional", m.group(0), re.I) else ""} {m.group(1)}%')
rule(r'increases ' + ADD + r'hit(?:-based)? physical damage (?:by )?' + ADD + N + '%',
     lambda m: f'เพิ่ม HIT Damage ทางกายภาพ{"ขึ้นอีก" if re.search("additional", m.group(0), re.I) else ""} {m.group(1)}%')
rule(r'(?:additional\s+)?hit(?:-based)? physical damage\s*\+\s*' + N + '%',
     lambda m: f'เพิ่ม HIT Damage ทางกายภาพ{"ขึ้นอีก" if re.search("additional", m.group(0), re.I) else ""} {m.group(1)}%')
rule(r'(?:additionally )?increases ' + ADD + r'critical damage (?:by )?' + ADD + N + '%',
     lambda m: f'เพิ่ม Critical Damage{"ขึ้นอีก" if re.search("additional", m.group(0), re.I) else ""} {m.group(1)}%')
rule(r'reduces critical damage by ' + N + '%', lambda m: f'ลด Critical Damage {m.group(1)}%')
rule(r'(additional\s+)?critical damage\s*\+\s*' + N + '%', lambda m: f'Critical Damage + {m.group(2)}%' + (' เพิ่มเติม' if m.group(1) else ''))

# against size / element / race / class
TGT = [
    (r'(?:against|to) (?:enemies of )?all sizes?(?: enemies| monsters)?', 'ต่อศัตรูทุกขนาด'),
    (r'(?:against|to) (?:enemies of )?all (?:properties|property|elements?|elemental)(?: enemies| monsters)?', 'ต่อศัตรูทุกธาตุ'),
    (r'(?:against|to) all (?:property|element) enemies', 'ต่อศัตรูทุกธาตุ'),
    (r'(?:against|to) all (?:race|races) (?:monsters|enemies)(?: \((?:except|excluding) players?\))?', 'ต่อศัตรูทุกเผ่า (ยกเว้น Player)'),
    (r'(?:against|to) (?:monsters of )?all races?(?: \((?:except|excluding) players?\))?', 'ต่อศัตรูทุกเผ่า (ยกเว้น Player)'),
    (r'(?:against|to) boss(?: class| type)? (?:monsters|enemies)', 'ต่อมอนสเตอร์ประเภท Boss'),
    (r'(?:against|to) normal(?: class| type)? (?:monsters|enemies)', 'ต่อมอนสเตอร์ประเภท Normal'),
]
for p, th in TGT:
    for kind, kth in ((r'physical\s*/\s*magic(?:al)?', 'ทางกายภาพ/เวทมนตร์'), ('physical', 'ทางกายภาพ'), ('(?:magic|magical)', 'ทางเวทมนตร์')):
        rule(r'(?:additionally )?increases ' + ADD + kind + r' damage ' + p + r' (?:by )?' + ADD + N + r'%(\s*\((?:except|excluding) players?\))?',
             lambda m, th=th, kth=kth: f'เพิ่ม Damage {kth}{th}{"ขึ้นอีก" if re.search("additional", m.group(0), re.I) else ""} {m.group(1)}%')
        rule(r'(?:additional\s+)?' + kind + r' damage ' + p + r'\s*\+\s*' + N + r'%(\s*\((?:except|excluding) players?\))?',
             lambda m, th=th, kth=kth: f'เพิ่ม Damage {kth}{th}{"ขึ้นอีก" if re.search("additional", m.group(0), re.I) else ""} {m.group(1)}%')
for kind, kth in (('physical', 'ทางกายภาพ'), ('(?:magic|magical)', 'ทางเวทมนตร์')):
    rule(r'(additional\s+)?' + kind + r' damage (?:against|to) ' + ELIST + r' (?:property|element) (?:enemies|monsters)\s*\+\s*' + N + '%',
         lambda m, kth=kth: f'เพิ่ม Damage {kth}ต่อศัตรูธาตุ {elist(m.group(2))}{"ขึ้นอีก" if m.group(1) else ""} {m.group(3)}%')
    rule(r'(?:additionally )?increases ' + ADD + kind + r' damage (?:against|to) ' + ELIST + r' (?:property|element) (?:enemies|monsters) (?:by )?' + ADD + N + '%',
         lambda m, kth=kth: f'เพิ่ม Damage {kth}ต่อศัตรูธาตุ {elist(m.group(1))}{"ขึ้นอีก" if re.search("additional", m.group(0), re.I) else ""} {m.group(2)}%')
    rule(r'(?:additionally )?increases ' + ADD + kind + r' damage (?:against|to) (\w[\w-]*) (?:race )?(?:monsters|enemies) (?:by )?' + ADD + N + '%',
         lambda m, kth=kth: (f'เพิ่ม Damage {kth}ต่อมอนสเตอร์เผ่า {RACE[m.group(1).lower()]}{"ขึ้นอีก" if re.search("additional", m.group(0), re.I) else ""} {m.group(2)}%'
                             if m.group(1).lower() in RACE else m.group(0)))
    rule(r'(?:additionally )?increases ' + ADD + kind + r' damage (?:against|to) (small|medium|large) (?:size )?(?:monsters|enemies) (?:by )?' + ADD + N + '%',
         lambda m, kth=kth: f'เพิ่ม Damage {kth}ต่อศัตรู{SIZE[m.group(1).lower()]}{"ขึ้นอีก" if re.search("additional", m.group(0), re.I) else ""} {m.group(2)}%')
# magic damage of an element
rule(r'(?:additionally )?increases ' + ADD + r'(?:all (?:property|element(?:al)?) magic(?:al)? damage|magic(?:al)? damage of all elements|all element magic damage) (?:by )?' + ADD + N + '%',
     lambda m: f'เพิ่ม Damage ทางเวทมนตร์ทุกธาตุ{"ขึ้นอีก" if re.search("additional", m.group(0), re.I) else ""} {m.group(1)}%')
rule(r'(additional\s+)?all (?:element|property)(?:al)? magic(?:al)? damage\s*\+\s*' + N + '%',
     lambda m: f'เพิ่ม Damage ทางเวทมนตร์ทุกธาตุ{"ขึ้นอีก" if m.group(1) else ""} {m.group(2)}%')
rule(r'(?:additionally )?(?:increases )?' + ELIST + r' (?:property |element(?:al)? )?magic(?:al)? damage (?:by )?' + ADD + N + '%',
     lambda m: f'เพิ่ม Damage ทางเวทมนตร์ธาตุ {elist(m.group(1))}{"ขึ้นอีก" if re.search("additional", m.group(0), re.I) else ""} {m.group(2)}%')
rule(r'(?:additional\s+)?' + ELIST + r' (?:property |element(?:al)? )?magic(?:al)? damage\s*\+\s*' + N + '%',
     lambda m: f'เพิ่ม Damage ทางเวทมนตร์ธาตุ {elist(m.group(1))}{"ขึ้นอีก" if re.search("additional", m.group(0), re.I) else ""} {m.group(2)}%')
# ignore DEF / RES
for what, wth in (('physical resistance', 'พลังต้านทานทางกายภาพ'), ('magical resistance|magic resistance', 'พลังต้านทานทางเวทมนตร์'),
                  ('physical and magical resistance|physical/magical resistance', 'พลังต้านทานทางกายภาพ/เวทมนตร์'),
                  (r'physical\s*/\s*magical defense|physical and magical defense', 'พลังป้องกันทางกายภาพ/เวทมนตร์'),
                  ('physical defense|DEF', 'พลังป้องกันทางกายภาพ'), ('magical defense|magic defense|MDEF', 'พลังป้องกันทางเวทมนตร์'),
                  ('RES', 'พลังต้านทานทางกายภาพ'), ('MRES', 'พลังต้านทานทางเวทมนตร์')):
    rule(r'ignores? ' + N + r'%? (?:of )?(?:the )?(?:' + what + r') of all (?:race )?(?:monsters|enemies|races)(?: \((?:except|excluding) players?\))?',
         lambda m, wth=wth: f'เพิกเฉยต่อ{wth}ของศัตรูทุกเผ่า (ยกเว้น Player) {m.group(1)}%')
    rule(r'ignores? (?:' + what + r') of all (?:race )?(?:monsters|enemies|races)(?: \((?:except|excluding) players?\))? (?:by )?' + N + r'%(\s*\((?:except|excluding) players?\))?',
         lambda m, wth=wth: f'เพิกเฉยต่อ{wth}ของศัตรูทุกเผ่า (ยกเว้น Player) {m.group(1)}%')
    rule(r'ignores? (?:' + what + r') of (?:boss(?: class)?) monsters (?:by )?' + N + '%', lambda m, wth=wth: f'เพิกเฉยต่อ{wth}ของมอนสเตอร์ประเภท Boss {m.group(1)}%')
    rule(r'ignores? (?:' + what + r') of normal(?: class)? monsters (?:by )?' + N + '%', lambda m, wth=wth: f'เพิกเฉยต่อ{wth}ของมอนสเตอร์ประเภท Normal {m.group(1)}%')
# --- cast / delay / speed ----------------------------------------------------------------------------------------------
rule(r'(?:additional )?(?:increases )?attack speed(?: increase)? \((?:reduces )?(?:additional )?(?:after[- ]attack delay|delay after attack|after cast delay|attack delay)\s*(?:by\s*|-\s*)' + ADD + N + r'%\)',
     lambda m: f'เพิ่มความเร็วในการโจมตี (ลด Delay หลังการโจมตี{"ลงอีก" if re.search("additional", m.group(0), re.I) else ""} {m.group(1)}%)')
rule(r'reduces ' + ADD + r'variable cast(?:ing)? time by ' + ADD + N + '%',
     lambda m: f'ลดระยะเวลาร่ายแบบแปรผัน{"ลงอีก" if re.search("additional", m.group(0), re.I) else ""} {m.group(1)}%')
rule(r'(additional\s+)?variable cast(?:ing)? time\s*-\s*' + N + '%', lambda m: f'ลดระยะเวลาร่ายแบบแปรผัน{"ลงอีก" if m.group(1) else ""} {m.group(2)}%')
rule(r'reduces ' + ADD + r'fixed cast(?:ing)? time by ' + ADD + N + r' ?(?:seconds?|sec)',
     lambda m: f'ลดระยะเวลาร่ายแบบคงที่{"ลงอีก" if re.search("additional", m.group(0), re.I) else ""} {m.group(1)} วินาที')
rule(r'(additional\s+)?fixed cast(?:ing)? time\s*-\s*' + N + r' ?(?:seconds?|sec)', lambda m: f'ลดระยะเวลาร่ายแบบคงที่{"ลงอีก" if m.group(1) else ""} {m.group(2)} วินาที')
rule(r'reduces ' + ADD + r'fixed cast(?:ing)? time by ' + ADD + N + '%', lambda m: f'ลดระยะเวลาร่ายแบบคงที่ {m.group(1)}%')
rule(r'reduces ' + ADD + r'(?:after[- ]cast delay|delay after (?:using )?skills?|skill delay) by ' + ADD + N + '%',
     lambda m: f'ลด Delay หลังใช้สกิล{"ลงอีก" if re.search("additional", m.group(0), re.I) else ""} {m.group(1)}%')
rule(r'(additional\s+)?after[- ]cast delay\s*-\s*' + N + '%', lambda m: f'ลด Delay หลังใช้สกิล{"ลงอีก" if m.group(1) else ""} {m.group(2)}%')
rule(r'reduces ' + ADD + r'global cool ?(?:down|time) by ' + ADD + N + '%',
     lambda m: f'ลด Global Cooldown{"ลงอีก" if re.search("additional", m.group(0), re.I) else ""} {m.group(1)}%')
rule(r'(additional\s+)?global cool ?(?:down|time)\s*-\s*' + N + '%', lambda m: f'ลด Global Cooldown{"ลงอีก" if m.group(1) else ""} {m.group(2)}%')
rule(r'increases (?:healing|heal) (?:effectiveness|power|amount)(?: of skills?)? by ' + N + '%', lambda m: f'เพิ่มประสิทธิภาพการฮีล {m.group(1)}%')
rule(r'increases (?:the )?(?:amount of )?HP recovery (?:received|from items) by ' + N + '%', lambda m: f'เพิ่มการฟื้นฟู HP ที่ได้รับ {m.group(1)}%')
rule(r'reduces (?:damage taken|damage received) from ' + ELIST + r' (?:property|element)(?: attacks?)? by ' + N + '%',
     lambda m: f'เพิ่มความต้านทานต่อการโจมตีธาตุ {elist(m.group(1))} {m.group(2)}%')
rule(r'increases resistance (?:against|to) ' + ELIST + r' (?:property|element) (?:attacks? )?by ' + N + '%',
     lambda m: f'เพิ่มความต้านทานต่อการโจมตีธาตุ {elist(m.group(1))} {m.group(2)}%')

# --- plain stats -------------------------------------------------------------------------------------------------------
STAT = {'atk': 'ATK', 'matk': 'MATK', 'p.atk': 'P.ATK', 's.matk': 'S.MATK', 'cri': 'CRI', 'crt': 'CRT', 'c.rate': 'C.Rate',
        'hit': 'HIT', 'flee': 'FLEE', 'def': 'DEF', 'mdef': 'MDEF', 'res': 'RES', 'mres': 'MRES', 'h.plus': 'H.Plus', 'aspd': 'ASPD',
        'maxhp': 'MaxHP', 'max hp': 'MaxHP', 'mhp': 'MaxHP', 'maxsp': 'MaxSP', 'max sp': 'MaxSP', 'msp': 'MaxSP', 'maxap': 'MaxAP',
        'str': 'STR', 'agi': 'AGI', 'vit': 'VIT', 'int': 'INT', 'dex': 'DEX', 'luk': 'LUK', 'pow': 'POW', 'sta': 'STA', 'wis': 'WIS',
        'spl': 'SPL', 'con': 'CON', 'perfect hit': 'Perfect Hit', 'perfect dodge': 'Perfect Dodge', 'all stats': 'All Stats'}
STATRE = '|'.join(sorted((re.escape(k) for k in STAT), key=len, reverse=True))
rule(r'(?<![\w.])(additional(?:ly)?\s+)?(' + STATRE + r')\s*([+-])\s*' + N + r'(%?)(?![\w%])',
     lambda m: f'{STAT[m.group(2).lower()]} {m.group(3)} {m.group(4)}{m.group(5)}' + (' เพิ่มเติม' if m.group(1) else ''))
rule(r'\bincreases (' + STATRE + r') by ' + N + r'(%?)', lambda m: f'{STAT[m.group(1).lower()]} + {m.group(2)}{m.group(3)}')
rule(r'\b(?:ignore|ignores) size penalty\b', 'ไม่มีผลลดดาเมจตามขนาด')
rule(r'\bfor ' + N + r' seconds\b', lambda m: f'เป็นเวลา {m.group(1)} วินาที')
rule(r'\(except(?:ing)? players?\)|\(excluding players?\)', '(ยกเว้น Player)')
rule(r'\bper (?:each )?' + N + r' refine levels?\b', lambda m: f'ทุก ๆ การอัพเกรด {m.group(1)} ขั้น')

rule(r'(\d%?) and (?=[A-Z])', lambda m: m.group(1) + ', ', 0)

rule(r'(?:additionally )?increases ' + ADD + TK + r' damage (?:against|to) (.+?) (?:by )?' + ADD + N + r'%(\s*\((?:except|excluding) players?\))?',
     lambda m: f'เพิ่ม Damage {TKTH(m.group(1))}ต่อ{target_th(m.group(2))}{"ขึ้นอีก" if re.search("additional", m.group(0), re.I) else ""} {m.group(3)}%' + (' (ยกเว้น Player)' if m.group(4) else ''))
# skills
rule(r'(?:additionally )?increases ' + ADD + r'(?:the )?damage of ([^,\d+%]+?(?:,\s*[^,\d+%]+?)*) (?:by )?' + ADD + N + '%',
     lambda m: f'เพิ่ม Damage สกิล {names(m.group(1))}{"ขึ้นอีก" if re.search("additional", m.group(0), re.I) else ""} {m.group(2)}%')
rule(r'(?:additionally )?increases ' + ADD + r'([^,\d+%]+?(?:,\s*[^,\d+%]+?)*) damage (?:by )?' + ADD + N + '%',
     lambda m: f'เพิ่ม Damage สกิล {names(m.group(1))}{"ขึ้นอีก" if re.search("additional", m.group(0), re.I) else ""} {m.group(2)}%')
rule(r'(?:additional\s+)?([A-Z][\w\'\-]*(?:\s+(?:[A-Z][\w\'\-]*|of|the|and|for|de|des|la|in|on|-))*?) damage\s*\+\s*' + N + '%',
     lambda m: f'เพิ่ม Damage สกิล {names(m.group(1))}{"ขึ้นอีก" if re.search("additional", m.group(0), re.I) else ""} {m.group(2)}%', 0)
rule(r'reduces ' + ADD + r'(?:the )?(?:skill )?cool ?(?:down|time) of (.+?) (?:skill )?by ' + ADD + N + r' ?(?:seconds?|sec)',
     lambda m: f'ลด Cooldown สกิล {names(m.group(1))}{"ลงอีก" if re.search("additional", m.group(0), re.I) else ""} {m.group(2)} วินาที')
rule(r'reduces ' + ADD + r'(.+?) (?:skill )?cool ?(?:down|time) by ' + ADD + N + r' ?(?:seconds?|sec)',
     lambda m: f'ลด Cooldown สกิล {names(m.group(1))}{"ลงอีก" if re.search("additional", m.group(0), re.I) else ""} {m.group(2)} วินาที')
rule(r'(.+?) cool ?(?:down|time)\s*-\s*' + N + r' ?(?:seconds?|sec)', lambda m: f'ลด Cooldown สกิล {names(m.group(1))} {m.group(2)} วินาที')
rule(r'reduces ' + ADD + r'(?:the )?(?:variable cast(?:ing)? time|variable casting) of (.+?) by ' + ADD + N + '%',
     lambda m: f'ลดระยะเวลาร่ายแบบแปรผันของสกิล {names(m.group(1))} {m.group(2)}%')
rule(r'reduces ' + ADD + r'(?:the )?SP (?:cost|consumption) of (.+?) by ' + ADD + N + '%?', lambda m: f'ลดการใช้ SP ของสกิล {names(m.group(1))} {m.group(2)}')


# what a line may still hold in English once translated (names are fine; these words are not)
LEFT = re.compile(r'\b(increases?|reduces?|against|againt|enemies|monsters|refine|levels?|every|additional(?:ly)?|if|when|by|the|is|are|and|or|with|for|seconds?|equipped|higher|chance|physical|magic(?:al)?|property|element|using|grants?|effects?|can|be|this|that|it|its|from|to)\b', re.I)
COLOR = re.compile(r'\^[0-9a-fA-F]{6}')


def tr_line(line):
    raw = COLOR.sub('', line).rstrip()
    core = raw.strip()
    if not core or re.search('[฀-๿]', core) or re.fullmatch(r'[_\-=\s.]+', core):
        return raw, True
    if core in MANUAL:
        return MANUAL[core], True
    tail = ',' if core.rstrip('.').endswith(',') else ''
    core = core.rstrip('., ')
    s = re.sub(r'\bagainst?t\b|\bagaint\b', 'against', core)
    s = re.sub(r'\b[Ii]ncrease\b(?=\s+(?:the\s+)?(?:[A-Za-z]))(?!\s+by)', 'increases', s)
    s = re.sub(r'\b(?:[Dd]ecreases?|[Rr]educe)\b(?!\s+by)', 'reduces', s)
    s = re.sub(r'\b[Ii]gnore\b', 'ignores', s)
    s = re.sub(r'\bproptery\b', 'property', s)
    s = re.sub(r'\breduces reduces\b', 'reduces', s)
    s = re.sub(r'\bincreases ((?:[\w/ ]+?) (?:physical|magical|critical) damage|critical damage)(?:,| and) ((?:[\w/ ]+?) (?:physical|magical|critical)(?: damage)?) damage by ((?:additional )?\d+%)',
               lambda m: f'increases {m.group(1)} by {m.group(3)}, increases {re.sub(r" damage$", "", m.group(2))} damage by {m.group(3)}', s, flags=re.I)
    s = re.sub(r'\bincreases ((?:[\w/ ]+?) (?:physical|magical) damage|critical damage) and ((?:[\w/ ]+?) (?:physical|magical)) damage by ((?:additional )?\d+%)',
               lambda m: f'increases {m.group(1)} by {m.group(3)}, increases {m.group(2)} damage by {m.group(3)}', s, flags=re.I)
    s = re.sub(r'\bphysical and magical damage\b', 'physical/magical damage', s, flags=re.I)
    s = re.sub(r'\bboss type (monsters|enemies)\b', r'boss \1', s, flags=re.I)
    s = re.sub(r'\bnormal and boss type (monsters|enemies)\b', r'normal and boss \1', s, flags=re.I)
    s = re.sub(r'(\d%?),? and (?=(?:increases|reduces|ignores?)\b)', r'\1, ', s, flags=re.I)
    s = re.sub(r'(\d%?),? and (?=(?:additional )?[a-z][^,]*? by \d)', r'\1, increases ', s)
    s = re.sub(r'\b(?:Physical|Magic(?:al)?) damage to all (sizes?|elements?|properties|races?) targets', lambda m: m.group(0).replace(' targets', ' enemies'), s, flags=re.I)
    s = re.sub(r'\bto all (size|element|property) targets\b', r'to all \1 enemies', s, flags=re.I)
    s = re.sub(r'\bAll-element\b', 'All element', s)
    for rx, rep in R:
        s = rx.sub(rep, s)
    s = re.sub(r',\s*,', ',', s)
    s = re.sub(r'\s+,', ',', s)
    s = re.sub(r'\.\s*$', '', s) if re.search('[฀-๿]', s) else s
    s = re.sub(r'^\s+', '', s)
    s = re.sub(r'(\d%?),? and (?=เพิ่ม|ลด|เมื่อ|[A-Z.]+ [+-])', r'\1, ', s)
    s = re.sub(r'(Hack|Heaven|Sword|Spear) และ (Slasher|Earth|Shield)', r'\1 and \2', s)
    s = re.sub(r'([A-Za-z0-9)])(ขึ้นอีก|ลงอีก)', r'\1 \2', s)
    s = re.sub(r'[,.]\s*$', '', s) + tail
    probe = re.sub(r'(สกิล|ร่วมกับ|เรียนรู้สกิล|ใช้สกิล|ของสกิล|Damage สกิล) [^,]*', '', s)
    probe = re.sub(r'Grade [A-D]', '', probe)
    probe = re.sub(r'ประเภท : .*|ตำแหน่ง.*|อาชีพที่ใส่ได้ : .*', '', probe)
    ok = not LEFT.search(probe)
    return s, ok


out, left = {}, {}
for sid, x in items.items():
    desc = x.get('description') or '\n'.join(x.get('desc') or [])     # ext_new_items.json / extra_items.json
    lines = []
    for l in desc.split('\n'):
        t, ok = tr_line(l)
        lines.append(t)
        if not ok:
            left.setdefault(COLOR.sub('', l).strip(), []).append(sid)
    out[sid] = lines
json.dump(out, open(out_p, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
rep = sorted(left.items(), key=lambda t: -len(t[1]))
open(rep_p, 'w', encoding='utf-8').write('\n'.join(f'{len(v)}\t{k}\t{tr_line(k)[0]}' for k, v in rep) + '\n')
tot = sum(len(v) for v in out.values())
print(f'items {len(out)} lines {tot} still English {sum(len(v) for v in left.values())} (distinct {len(left)})')
