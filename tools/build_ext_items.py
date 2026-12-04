"""Add the items of tools/ext_new_items.json (in neither the GGT client list nor the server item_db) to data/items.json.

usage: build_ext_items.py <server root> <data dir> <report.txt>       (run after build_ggt_items.py)
Their bonuses come in the item list's notation, one list of values per bonus key:
  "N"                      flat
  "A---N"                  every A refine of the item: +N            "A===N"  refine of the item >= A: +N
  "<conditions>===N"       +N when every condition holds             "<conditions>---N"  per step of the last condition
conditions: EQUIP[a&&b||c] (worn items, by name), GRADE[slot==C] / GRADES[a==A&&b==A] (enchant grade, at least),
REFINE[slot,slot==N] (refine sum, at least / per N), REFINE[N] (this item's refine >= N), LEARN_SKILL[name==lv]
(skill level at least / per lv), SUM[level==N] / SUM[str,dex==N] (base level or stats, at least / per N), str:N / level:N(a-b)
(stat at least / per N), LEVEL[N] (base level), ITEM_LV[me==N] (level of the item it sits in), WEAPON_TYPE[...], USED[job||job].
Unknown keys or forms are left out and listed in the report.
"""
import json, os, re, sys

root, data, report_path = sys.argv[1:4]
here = os.path.dirname(os.path.abspath(__file__))
src = json.load(open(os.path.join(here, 'ext_new_items.json'), encoding='utf-8'))
items = json.load(open(os.path.join(data, 'items.json'), encoding='utf-8'))
items = {k: v for k, v in items.items() if v.get('src') != 'ext'}           # rebuild idempotently
skills = json.load(open(os.path.join(data, 'skills.json'), encoding='utf-8'))
skills = skills.get('skills', skills)
SKILL = {re.sub(r'\s+', ' ', (v.get('name') or '')).strip().lower(): k for k, v in skills.items() if isinstance(v, dict)}
for l in open(os.path.join(root, 'db', 're', 'skill_db.yml'), encoding='utf-8', errors='replace'):     # every skill, passives too
    m = re.match(r'\s+Name:\s*(\w+)\s*$', l)
    if m:
        _last = m.group(1)
    m = re.match(r'\s+Description:\s*(.+?)\s*$', l)
    if m:
        SKILL.setdefault(re.sub(r'\s+', ' ', m.group(1).strip('"')).lower(), _last)
SKILL_ALIAS = {'genesis ray': 'LG_RAYOFGENESIS', 'lightening bolt': 'MG_LIGHTNINGBOLT', 'high magnum break': 'SM_MAGNUM',
               "god's hammer": 'RL_HAMMER_OF_GOD', 'vanishing buster': 'RL_BANISHING_BUSTER', 'acidified zone earth': 'BO_ACIDIFIED_ZONE_GROUND',
               'sprit of life': 'SU_SPIRITOFLIFE', 'abr - infinity': 'MT_ABR_INFINITY',
               # list names that differ from skill_db, checked against the item's Divine Pride (Aegis) script
               'flaming petals': 'NJ_KOUENKA', 'freezing spear': 'NJ_HYOUSENSOU', 'knuckle boost': 'NC_BOOSTKNUCKLE',
               'dragonic breath': 'RK_DRAGONBREATH', 'poison burst': 'SO_POISON_BUSTER', 'activation attack machine': 'MT_A_MACHINE',
               'two hand axe defending': 'MT_TWOAXEDEF', 'spear & sword mastery': 'IG_SPEAR_SWORD_M', 'hot barrel': 'RL_HEAT_BARREL',
               'trap research': 'RA_RESEARCHTRAP', 'pfi': 'NW_P_F_I', 'p.f.i': 'NW_P_F_I', 'fire earth research': 'NC_RESEARCHFE',
               'platinum altar': 'RL_P_ALTER'}
# kRO skills the server does not have yet (tools/build_kro_new_skills.py): bonuses for them are written anyway, ready for
# when the server adds the skills (rAthena ignores bSkillAtk for an unknown name only with a warning, so these items
# stay sim-only until then)
KRO_NEW = json.load(open(os.path.join(here, 'kro_new_skills.json'), encoding='utf-8'))
for _a, _v in KRO_NEW.items():
    if _v.get('name') and not _v.get('nameGuessed'):
        SKILL_ALIAS.setdefault(re.sub(r'\s+', ' ', _v['name']).strip().lower(), _a)

clean = lambda n: re.sub(r'\s*\[\d\]\s*$', '', n or '').strip()
NAME2ID = {}
for k, v in items.items():
    NAME2ID.setdefault(clean(v.get('name')).lower(), int(k))
for k, n in src['names'].items():
    NAME2ID.setdefault(clean(n).lower(), int(k))
NAME2ID.update({'master weapon shadow': 24792, 'master shield shadow': 24793})   # list wording of Master Shadow Weapon / Shield

# --- item kind -------------------------------------------------------------------------------------------------
WEAPON = {256: 'Dagger', 257: '1hSword', 258: '2hSword', 259: '1hSpear', 260: '2hSpear', 261: '1hAxe', 262: '2hAxe', 263: 'Mace',
          264: '2hMace', 265: 'Staff', 266: '2hStaff', 267: 'Bow', 268: 'Knuckle', 269: 'Musical', 270: 'Whip', 271: 'Book', 272: 'Katar',
          273: 'Revolver', 274: 'Rifle', 275: 'Gatling', 276: 'Shotgun', 277: 'Grenade', 278: 'Huuma'}
TWO_HAND = {'2hSword', '2hSpear', '2hAxe', '2hMace', '2hStaff', 'Bow', 'Katar', 'Huuma', 'Revolver', 'Rifle', 'Gatling', 'Shotgun', 'Grenade'}
ARMOR = {510: ['Right_Accessory'], 511: ['Left_Accessory'], 513: ['Armor'], 514: ['Left_Hand'], 515: ['Garment'], 516: ['Shoes'],
         517: ['Both_Accessory']}
HEAD = {'upper': 'Head_Top', 'top': 'Head_Top', 'middle': 'Head_Mid', 'lower': 'Head_Low'}
SHADOW = {280: 'Shadow_Weapon', 526: 'Shadow_Armor', 527: 'Shadow_Shield', 528: 'Shadow_Shoes', 529: 'Shadow_Right_Accessory', 530: 'Shadow_Left_Accessory'}
COSTUME = {512: 'Costume_Head_Top', 519: 'Costume_Head_Top', 520: 'Costume_Head_Mid', 521: 'Costume_Head_Low', 515: 'Costume_Garment', 522: 'Costume_Garment'}
COMPOUND = {'weapon': ['Right_Hand'], 'armor': ['Armor'], 'padded armor': ['Armor'], 'garment': ['Garment'], 'shoes': ['Shoes'],
            'shield': ['Left_Hand'], 'headgear': ['Head_Low', 'Head_Mid', 'Head_Top'], 'upper': ['Head_Top'], 'middle': ['Head_Mid'],
            'lower': ['Head_Low'], 'accessory': ['Both_Accessory'], 'accessory (right)': ['Right_Accessory'],
            'accessory (left)': ['Left_Accessory'], 'earring': ['Shadow_Right_Accessory'], 'pendant': ['Shadow_Left_Accessory']}
POS = {0: ['Right_Hand'], 2: ['Right_Hand'], 16: ['Armor'], 4: ['Garment'], 64: ['Shoes'], 32: ['Left_Hand'], 769: ['Head_Low', 'Head_Mid', 'Head_Top'],
       136: ['Both_Accessory'], 8: ['Right_Accessory'], 128: ['Left_Accessory']}
# jobs: the list's class names -> rAthena Jobs + Classes (as data/items.json keeps them)
FOURTH = {'DragonKnight': 'Knight', 'Meister': 'Blacksmith', 'ShadowCross': 'Assassin', 'ArchMage': 'Wizard', 'Cardinal': 'Priest',
          'Windhawk': 'Hunter', 'ImperialGuard': 'Crusader', 'Biolo': 'Alchemist', 'AbyssChaser': 'Rogue', 'ElementalMaster': 'Sage',
          'Inquisitor': 'Monk', 'Troubadour': 'Bard', 'Trouvere': 'Dancer', 'SkyEmperor': 'Star_Gladiator', 'SoulAscetic': 'Soul_Linker',
          'Shinkiro': 'Ninja', 'Shiranui': 'Ninja', 'NightWatch': 'Gunslinger', 'HyperNovice': 'Super_Novice', 'SpiritHandler': 'Summoner',
          'Alitea': 'Karnos'}   # Druid line (kRO): Alitea items = Karnos line, 4th class
EXPANDED = {'Kagerou': 'Ninja', 'Oboro': 'Ninja', 'Rebellion': 'Gunslinger', 'Doram': 'Summoner', 'StarEmperor': 'Star_Gladiator',
            'SoulReaper': 'Soul_Linker'}


def kind(x, desc):
    t, s = x['itemTypeId'], x['itemSubTypeId']
    m = re.search(r'(?:Compound on|Location):\s*(?:\^\w{6})?([^\^\n]+)', desc)
    where = (m.group(1).strip().lower() if m else '')
    if t == 1 and s in WEAPON:
        sub = WEAPON[s]
        return {'type': 'Weapon', 'sub': sub, 'loc': ['Both_Hand'] if sub in TWO_HAND else ['Right_Hand']}
    if t == 2:
        if s == 512:
            parts = [HEAD.get(p.strip()) for p in re.split(r'[-/,]', (x.get('location') or where or 'upper').lower())]
            return {'type': 'Armor', 'loc': [p for p in parts if p] or ['Head_Top']}
        if s in ARMOR:
            return {'type': 'Armor', 'loc': ARMOR[s]}
    if t == 10 and s in SHADOW:
        return {'type': 'ShadowGear', 'loc': [SHADOW[s]]}
    if t == 9:
        return {'type': 'Armor', 'loc': [COSTUME.get(s, 'Costume_Head_Top')]}
    if t == 6 and s == 0:
        loc = POS.get(x.get('compositionPos')) if x.get('compositionPos') not in (None, 65535) else None
        return {'type': 'Card', 'loc': loc or COMPOUND.get(where, ['Right_Hand'])}
    if t in (6, 11):
        return {'type': 'Card', 'sub': 'Enchant', 'loc': []}
    return None


def jobs(classes):
    cls = [c for c in (classes or []) if c != 'all']
    if not cls:
        return {}
    j, tier = [], set()
    for c in cls:
        if c in FOURTH:
            j.append(FOURTH[c]); tier.add('Fourth')
        elif c in EXPANDED:
            j.append(EXPANDED[c]); tier.add('Third')
        else:
            j.append(c)                                   # e.g. Alitea / Karnos: classes the sim does not have
    out = {'jobs': sorted(set(j))}
    if tier:
        out['classes'] = sorted(tier)
    return out


# --- bonuses -----------------------------------------------------------------------------------------------------
BON = {'atk': 'bonus bBaseAtk,{}', 'matk': 'bonus bMatk,{}', 'atkPercent': 'bonus bAtkRate,{}', 'matkPercent': 'bonus bMatkRate,{}',
       'pAtk': 'bonus bPAtk,{}', 'sMatk': 'bonus bSMatk,{}', 'hp': 'bonus bMaxHP,{}', 'sp': 'bonus bMaxSP,{}', 'hpPercent': 'bonus bMaxHPrate,{}',
       'spPercent': 'bonus bMaxSPrate,{}', 'cri': 'bonus bCritical,{}', 'criDmg': 'bonus bCritAtkRate,{}', 'hit': 'bonus bHit,{}',
       'flee': 'bonus bFlee,{}', 'perfectHit': 'bonus bPerfectHitAddRate,{}', 'perfectDodge': 'bonus bFlee2,{}', 'aspd': 'bonus bAspd,{}',
       'aspdPercent': 'bonus bAspdRate,{}', 'vct': 'bonus bVariableCastrate,-({})', 'acd': 'bonus bDelayrate,-({})',
       'fct': 'bonus bFixedCast,-({})', 'range': 'bonus bLongAtkRate,{}', 'melee': 'bonus bShortAtkRate,{}', 'def': 'bonus bDef,{}',
       'mdef': 'bonus bMdef,{}', 'res': 'bonus bRes,{}', 'mres': 'bonus bMres,{}', 'allStatus': 'bonus bAllStats,{}',
       'allTrait': 'bonus bAllTraitStats,{}', 'cRate': 'bonus bCRate,{}', 'hPlus': 'bonus bHPlus,{}',
       'pene_res': 'bonus2 bIgnoreResRaceRate,RC_All,{}', 'pene_mres': 'bonus2 bIgnoreMResRaceRate,RC_All,{}',
       'ignore_size_penalty': 'bonus bNoSizeFix,{}'}
for st in ('str', 'agi', 'vit', 'int', 'dex', 'luk', 'pow', 'sta', 'wis', 'spl', 'con', 'crt'):
    BON[st] = 'bonus b' + st.capitalize() + ',{}'
ELE = {e.lower(): 'Ele_' + e for e in ('Neutral', 'Water', 'Earth', 'Fire', 'Wind', 'Poison', 'Holy', 'Dark', 'Ghost', 'Undead', 'All')}
RACE = {r.lower(): 'RC_' + r for r in ('Formless', 'Undead', 'Brute', 'Plant', 'Insect', 'Fish', 'Demon', 'DemiHuman', 'Angel', 'Dragon', 'All')}
SIZE = {'s': 'Size_Small', 'm': 'Size_Medium', 'l': 'Size_Large', 'all': 'Size_All'}
CLASS = {'all': 'Class_All', 'boss': 'Class_Boss', 'normal': 'Class_Normal'}
BONUS2 = {('p', 'element'): 'bAddEle', ('m', 'element'): 'bMagicAddEle', ('m', 'my_element'): 'bMagicAtkEle',
          ('p', 'size'): 'bAddSize', ('m', 'size'): 'bMagicAddSize', ('p', 'race'): 'bAddRace', ('m', 'race'): 'bMagicAddRace',
          ('p', 'class'): 'bAddClass', ('m', 'class'): 'bMagicAddClass', ('p', 'pene_race'): 'bIgnoreDefRaceRate',
          ('m', 'pene_race'): 'bIgnoreMdefRaceRate', ('p', 'pene_class'): 'bIgnoreDefClassRate', ('m', 'pene_class'): 'bIgnoreMdefClassRate'}


def skill_id(name):
    n = re.sub(r'\s+', ' ', name).strip().lower()
    return SKILL_ALIAS.get(n) or SKILL.get(n)


def bonus_of(key):
    """-> (template with {} for the value, value scale) or None"""
    if key in BON:
        return BON[key], (1000 if key == 'fct' else 1)
    m = re.fullmatch(r'(p|m)_(element|size|race|class|my_element|pene_race|pene_class)_(\w+)', key)
    if m:
        pm, what, arg = m.groups()
        tab = {'element': ELE, 'my_element': ELE, 'size': SIZE, 'race': RACE, 'class': CLASS, 'pene_race': RACE, 'pene_class': CLASS}[what]
        a, name = tab.get(arg.lower()), BONUS2.get((pm, what))
        return (f'bonus2 {name},{a},{{}}', 1) if a and name else None
    if key.startswith('cd__'):
        sk = skill_id(key[4:])
        return (f'bonus2 bSkillCooldown,"{sk}",-({{}})', 1000) if sk else None
    if key.startswith('vct__'):
        sk = skill_id(key[5:])
        return (f'bonus2 bVariableCastrate,"{sk}",-({{}})', 1) if sk else None
    if key == 'm_final':                         # Aegis AddSkillMDamage PROPERTY_All: magic damage of every element
        return 'bonus2 bMagicAtkEle,Ele_All,{}', 1
    if key == 'hitDmg':                          # Aegis AddDamage_HIT (kRO "명중 물리 데미지"): no rAthena bonus, sim shows it only
        return 'bonus bHitDamageRate,{}', 1
    if key.startswith(('drop', 'exp', 'p_final')):
        return None
    sk = skill_id(key)
    return (f'bonus2 bSkillAtk,"{sk}",{{}}', 1) if sk else None


SLOT = {'me': None, 'weapon': 'EQI_HAND_R', 'leftWeapon': 'EQI_HAND_L', 'shield': 'EQI_HAND_L', 'headUpper': 'EQI_HEAD_TOP',
        'headMiddle': 'EQI_HEAD_MID', 'headLower': 'EQI_HEAD_LOW', 'head_low': 'EQI_HEAD_LOW', 'armor': 'EQI_ARMOR', 'garment': 'EQI_GARMENT',
        'boot': 'EQI_SHOES', 'accLeft': 'EQI_ACC_L', 'accRight': 'EQI_ACC_R', 'shadowWeapon': 'EQI_SHADOW_WEAPON',
        'shadowShield': 'EQI_SHADOW_SHIELD', 'shadowArmor': 'EQI_SHADOW_ARMOR', 'shadowBoot': 'EQI_SHADOW_SHOES',
        'shadowEarring': 'EQI_SHADOW_ACC_R', 'shadowPendant': 'EQI_SHADOW_ACC_L'}
GRADE = {'D': 1, 'C': 2, 'B': 3, 'A': 4}
WTYPE = {'dagger': ['W_DAGGER'], 'sword': ['W_1HSWORD'], 'twohandSword': ['W_2HSWORD'], 'spear': ['W_1HSPEAR'], 'twohandSpear': ['W_2HSPEAR'],
         'axe': ['W_1HAXE'], 'twohandAxe': ['W_2HAXE'], 'mace': ['W_MACE'], 'twohandMace': ['W_2HMACE'], 'rod': ['W_STAFF'],
         'twohandRod': ['W_2HSTAFF'], 'bow': ['W_BOW'], 'fist': ['W_KNUCKLE'], 'instrument': ['W_MUSICAL'], 'whip': ['W_WHIP'],
         'book': ['W_BOOK'], 'katar': ['W_KATAR'], 'shuriken': ['W_HUUMA'], 'gun': ['W_REVOLVER', 'W_RIFLE', 'W_GATLING', 'W_SHOTGUN', 'W_GRENADE']}
STATP = {'str': 'bStr', 'agi': 'bAgi', 'vit': 'bVit', 'int': 'bInt', 'dex': 'bDex', 'luk': 'bLuk', 'pow': 'bPow', 'sta': 'bSta',
         'wis': 'bWis', 'spl': 'bSpl', 'con': 'bCon', 'crt': 'bCrt'}
JOBC = {'Swordman': 'BaseClass == Job_Swordman', 'Mage': 'BaseClass == Job_Mage', 'Archer': 'BaseClass == Job_Archer',
        'Acolyte': 'BaseClass == Job_Acolyte', 'Merchant': 'BaseClass == Job_Merchant', 'Thief': 'BaseClass == Job_Thief',
        'Taekwondo': 'BaseClass == Job_Taekwon', 'Gunslinger': 'BaseClass == Job_Gunslinger', 'Ninja': 'BaseClass == Job_Ninja',
        'Doram': 'BaseClass == Job_Summoner', 'SuperNovice': 'BaseJob == Job_Super_Novice', 'Super Novice': 'BaseJob == Job_Super_Novice',
        'RuneKnight': 'BaseJob == Job_Knight', 'Warlock': 'BaseJob == Job_Wizard', 'Ranger': 'BaseJob == Job_Hunter',
        'ArchBishop': 'BaseJob == Job_Priest', 'Mechanic': 'BaseJob == Job_Blacksmith', 'GuillotineCross': 'BaseJob == Job_Assassin',
        'RoyalGuard': 'BaseJob == Job_Crusader', 'Sorcerer': 'BaseJob == Job_Sage', 'Minstrel': 'BaseJob == Job_Bard',
        'Wanderer': 'BaseJob == Job_Dancer', 'Sura': 'BaseJob == Job_Monk', 'Genetic': 'BaseJob == Job_Alchemist',
        'ShadowChaser': 'BaseJob == Job_Rogue', 'Sage': 'BaseJob == Job_Sage', 'Rogue': 'BaseJob == Job_Rogue',
        'Kagerou': 'Class == Job_Kagerou', 'Oboro': 'Class == Job_Oboro', 'Rebellion': 'Class == Job_Rebellion',
        'StarEmperor': 'Class == Job_Star_Emperor', 'SoulReaper': 'Class == Job_Soul_Reaper'}
for c in FOURTH:
    JOBC.setdefault(c, 'Class == Job_' + re.sub(r'(?<=[a-z])(?=[A-Z])', '_', c))


class Unknown(Exception):
    pass


def refine_of(slot):
    return 'getrefine()' if SLOT.get(slot, 0) is None else f'getequiprefinerycnt({SLOT[slot]})'


def cond_and_step(tok):
    """one condition token -> (condition text, step expression or None, step size)"""
    m = re.fullmatch(r'EQUIP\[(.+)\]', tok)
    if m:
        alts = []
        for alt in m.group(1).split('||'):
            ids = []
            for n in alt.split('&&'):
                i = NAME2ID.get(clean(n).lower())
                if not i:
                    raise Unknown('unknown item ' + n)
                ids.append(str(i))
            alts.append('isequipped(' + ','.join(ids) + ')')
        return '(' + ' || '.join(alts) + ')', None, None
    m = re.fullmatch(r'GRADES?\[(.+)\]', tok)
    if m:
        cs = []
        for part in m.group(1).split('&&'):
            s, g = (p.strip() for p in part.split('=='))
            if s not in SLOT or g not in GRADE:
                raise Unknown('grade ' + part)
            gs = 'getenchantgrade()' if SLOT[s] is None else f'getenchantgrade({SLOT[s]})'
            cs.append(f'{gs} >= {GRADE[g]}')
        return ' && '.join(cs), None, None
    m = re.fullmatch(r'REFINE\[(\d+)\]', tok)
    if m:
        return f'getrefine() >= {m.group(1)}', 'getrefine()', int(m.group(1))
    m = re.fullmatch(r'REFINE\[([\w,]+)==(\d+)\]', tok)
    if m:
        slots = m.group(1).split(',')
        if any(s not in SLOT for s in slots):
            raise Unknown('refine ' + tok)
        e = ' + '.join(refine_of(s) for s in slots)
        e = f'({e})' if len(slots) > 1 else e
        return f'{e} >= {m.group(2)}', e, int(m.group(2))
    m = re.fullmatch(r'LEARN_SKILL\d?\[(.+)==(\d+)\]', tok)
    if m:
        sk = skill_id(m.group(1))
        if not sk:
            raise Unknown('skill ' + m.group(1))
        return f'getskilllv("{sk}") >= {m.group(2)}', f'getskilllv("{sk}")', int(m.group(2))
    m = re.fullmatch(r'SUM\[([\w,]+)==(\d+)\]', tok)
    if m:
        parts = []
        for p in m.group(1).split(','):
            if p == 'level':
                parts.append('BaseLevel')
            elif p == 'jobLevel':
                parts.append('JobLevel')
            elif p in STATP:
                parts.append(f'readparam({STATP[p]})')
            else:
                raise Unknown('sum ' + p)
        e = ' + '.join(parts)
        e = f'({e})' if len(parts) > 1 else e
        return f'{e} >= {m.group(2)}', e, int(m.group(2))
    m = re.fullmatch(r'LEVEL\[(\d+)\]', tok)
    if m:
        return f'BaseLevel >= {m.group(1)}', 'BaseLevel', int(m.group(1))
    m = re.fullmatch(r'ITEM_LV\[(\w+)==(\d+)\]', tok)
    if m:
        s = m.group(1)
        e = 'getequipweaponlv(EQI_HAND_R)' if s in ('me', 'weapon') else f'getequiparmorlv({SLOT.get(s, "EQI_ARMOR")})'
        return f'{e} == {m.group(2)}', None, None
    m = re.fullmatch(r'WEAPON_TYPE\[(.+)\]', tok)
    if m:
        ws = sum((WTYPE.get(w, []) for w in m.group(1).split('||')), [])
        if not ws:
            raise Unknown('weapon type ' + tok)
        return '(' + ' || '.join(f'getiteminfo(getequipid(EQI_HAND_R),ITEMINFO_VIEW) == {w}' for w in ws) + ')', None, None
    m = re.fullmatch(r'USED\[(.+)\]', tok)
    if m:
        cs = [JOBC.get(j.strip()) for j in m.group(1).split('||')]
        if not all(cs):
            raise Unknown('job ' + tok)
        return '(' + ' || '.join(cs) + ')', None, None
    m = re.fullmatch(r'(level|jobLevel|' + '|'.join(STATP) + r'):(\d+)(?:\((\d+)-(\d+)\))?', tok)
    if m:
        what, n = m.group(1), int(m.group(2))
        e = 'BaseLevel' if what == 'level' else 'JobLevel' if what == 'jobLevel' else f'readparam({STATP[what]})'
        if m.group(3):
            e = f'min({e},{m.group(4)})'
        return f'{e} >= {n}', e, n
    raise Unknown('condition ' + tok)


TOKEN = re.compile(r'[A-Z_]+\d?\[[^\]]*\]|(?:level|jobLevel|str|agi|vit|int|dex|luk|pow|sta|wis|spl|con|crt):\d+(?:\(\d+-\d+\))?')


def num(v):
    f = float(v)
    return int(f) if f == int(f) else f


AEGIS_ID = {}
_id = None
for l in open(os.path.join(root, 'db', 're', 'skill_db.yml'), encoding='utf-8', errors='replace'):
    m = re.match(r'\s+- Id:\s*(\d+)', l)
    if m:
        _id = m.group(1)
    m = re.match(r'\s+Name:\s*([A-Z0-9_]+)\s*$', l)
    if m and _id:
        AEGIS_ID[m.group(1)] = _id; _id = None
for _a, _v in KRO_NEW.items():
    AEGIS_ID.setdefault(_a, str(_v['id']))


def line(key, val):
    if key.startswith('chance__'):
        # a timed buff from the item (kRO: "when casting <skill>, for N seconds ..."): written as an autobonus so the
        # sim counts it only with procs switched on. Skill names inside the bonus string become ids (no nested quotes).
        inner = line(key[8:], val)
        m = re.fullmatch(r'if \((.*)\) \{ (.*) \}', inner)
        conds, stmt = (m.group(1), m.group(2)) if m else (None, inner)
        stmt = re.sub(r'"([A-Z0-9_]+)"', lambda t: AEGIS_ID.get(t.group(1), t.group(0)), stmt)
        if '"' in stmt:
            raise Unknown('chance skill id')
        ab = f'autobonus "{{ {stmt} }}",1000,30000;'
        return f'if ({conds}) {{ {ab} }}' if conds else ab
    b = bonus_of(key)
    if not b:
        raise Unknown('key ' + key)
    tpl, scale = b
    toks, rest = [], val
    while True:
        m = TOKEN.match(rest)
        if not m:
            break
        toks.append(m.group(0)); rest = rest[m.end():]
    conds, step = [], None
    m = re.fullmatch(r'(\d+)?(===|---)(-?[\d.]+)', rest)
    if m:
        lead, op, v = m.group(1), m.group(2), num(m.group(3)) * scale
        parsed = [cond_and_step(t) for t in toks]
        if lead:                                   # "A===V" / "A---V" after the conditions: refine of this item
            if op == '===':
                conds.append(f'getrefine() >= {lead}')
            else:
                step = ('getrefine()', int(lead))
        elif op == '---':
            if not parsed or parsed[-1][1] is None:
                raise Unknown('per-step without a step')
            step = (parsed[-1][1], parsed[-1][2]); parsed = parsed[:-1]
        conds = [c for c, _, _ in parsed] + conds
    elif re.fullmatch(r'-?[\d.]+', rest):              # "N", or "<conditions>N": flat when the conditions hold
        v = num(rest) * scale
        conds = [c for c, _, _ in (cond_and_step(t) for t in toks)]
    else:
        raise Unknown('form')
    if isinstance(v, float):
        if abs(v - round(v)) > 1e-9:
            raise Unknown('fraction')
        v = int(round(v))
    amount = f'({step[0]}/{step[1]})*{v}' if step else str(v)
    stmt = tpl.format(amount) + ';'
    return f'if ({" && ".join(conds)}) {{ {stmt} }}' if conds else stmt


report, added, n_lines, n_bad = [], 0, 0, 0
for sid, x in src['items'].items():
    desc = x.get('description') or ''
    k = kind(x, desc)
    if not k:
        report.append(f'{sid}\t{x["name"]}\t(kind {x["itemTypeId"]}/{x["itemSubTypeId"]} not handled)')
        continue
    rec = {'name': clean(x['name']), 'res': x.get('resName') or '', **k, 'slots': x.get('slots') or 0, 'src': 'ext'}
    if k['type'] == 'Weapon':
        rec['atk'] = x.get('attack') or 0
        rec['wlv'] = x.get('itemLevel') or 1
        m = re.search(r'MATK:\s*(?:\^\w{6})?(\d+)', desc)
        if m:
            rec['matk'] = int(m.group(1))
    elif x.get('defense'):
        rec['def'] = x['defense']
    if k['type'] == 'Armor' and x.get('itemLevel'):
        rec['alv'] = x['itemLevel']
    if x.get('weight'):
        rec['w'] = x['weight']
    if x.get('requiredLevel'):
        rec['elv'] = x['requiredLevel']
    if k['type'] in ('Weapon', 'Armor', 'ShadowGear') and not k['loc'][0].startswith('Costume'):
        rec['refine'] = True
    if x.get('canGrade'):
        rec['grade'] = True
    rec.update(jobs(x.get('usableClass')))
    lines = []
    for key, vals in (x.get('script') or {}).items():
        for v in vals:
            n_lines += 1
            try:
                lines.append(line(key, str(v)))
            except Unknown as e:
                n_bad += 1
                report.append(f'{sid}\t{x["name"]}\t{key} = {v}\t({e})')
    if lines:
        rec['script'] = '\n'.join(lines)
    items[sid] = rec
    added += 1
# server items that GGT changed: follow GGT (tools/ggt_item_overrides.json)
_ov = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'ggt_item_overrides.json'), encoding='utf-8'))['items']
for _id, _o in _ov.items():
    if _id in items:
        items[_id].update({k: v for k, v in _o.items() if k != 'note'}); items[_id]['ggtOverride'] = True
for _v in items.values():                                    # client names with stray spaces ("Baby Dragon Hat ")
    if isinstance(_v.get('name'), str): _v['name'] = re.sub(r'\s+', ' ', _v['name']).strip()
for _id, _o in json.load(open(os.path.join(here, 'ko_th.json'), encoding='utf-8'))['items'].items():   # Korean client names -> Thai / English
    if _id in items and _o.get('name'):
        items[_id]['name'] = _o['name']
# items the user does not want in the simulator (2026-12-04): (Bound) copies, [Not For Sale] and Combination items
_NOT_WANTED = re.compile(r'\(Bound\)|Not\s*For\s*Sale|\bCombination\b|\[Rental\]|Modification Cube|^IDTest', re.I)   # + [Rental], Modification Cube, Temporal Boots / Transcendent (user 2026-12-04), IDTest test items
_KEEP_STAT_BOOTS = re.compile(r'^Temporal (?:Str|Int|Agi|Vit|Dex|Luk) Boots\b|^Temporal Boots (?:Str|Int|Agi|Vit|Dex|Luk)\b', re.I)   # Temporal Stat Boots (with / without slot) stay (user 2026-12-04)
_gone = {k for k, v in items.items() if _NOT_WANTED.search(v.get('name') or '') and not _KEEP_STAT_BOOTS.search(v.get('name') or '')}
_gone |= set(json.load(open(os.path.join(here, 'pvp_woe_excluded.json'), encoding='utf-8'))['items']) & set(items)   # PvP / WoE gear (user 2026-12-04)
items = {k: v for k, v in items.items() if k not in _gone}
_cp = os.path.join(data, 'combos.json')
_cb = json.load(open(_cp, encoding='utf-8'))
for _c in _cb:
    _c['sets'] = [st for st in _c['sets'] if not any(str(i) in _gone for i in st)]
json.dump([_c for _c in _cb if _c['sets']], open(_cp, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('left out (Bound / Not For Sale / Combination / Rental / Modification Cube / IDTest / PvP + WoE):', len(_gone))
json.dump(dict(sorted(items.items(), key=lambda t: int(t[0]))), open(os.path.join(data, 'items.json'), 'w', encoding='utf-8'),
          ensure_ascii=False, separators=(',', ':'))
open(report_path, 'w', encoding='utf-8').write('\n'.join(report) + '\n')
print(f'items added {added} | bonus values {n_lines}, not converted {n_bad} (report: {report_path})')
