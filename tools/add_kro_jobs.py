"""Adds what the server does not have yet to the sim data: the Druid / Karnos / Alitea jobs (tools/kro_new_jobs.json,
estimated tables) and the kRO skills of tools/kro_skill_data.json (Druid line + newer 4th-job skills) with skill-ratio
code in the same form as build_skills_data.py output. Run after build_skills_data.py, build_status_data.py and
build_script_constants.py (they rewrite these files).
usage: python add_kro_jobs.py <data dir>"""
import json
import os
import sys

data = sys.argv[1]
here = os.path.dirname(os.path.abspath(__file__))
spec = json.load(open(os.path.join(here, 'kro_new_jobs.json'), encoding='utf-8'))
sk = json.load(open(os.path.join(here, 'kro_skill_data.json'), encoding='utf-8'))
P = lambda n: os.path.join(data, n)
status, skills, consts = (json.load(open(P(n), encoding='utf-8')) for n in ('status.json', 'skills.json', 'constants.json'))

# ---------------------------------------------------------------- jobs
for j in spec['jobs']:
    src, asrc = status['classes'][j['tablesFrom']], status['classes'][j['aspdFrom']]
    cls = {k: src[k] for k in ('maxBase', 'maxJob', 'maxWeight', 'hp', 'sp', 'ap', 'bonus')}
    cls['aspd'] = {w: asrc['aspd'][w] for w in spec['weapons'] if w in asrc['aspd']}
    cls['estimated'] = {'tables': j['tablesFrom'], 'aspd': j['aspdFrom']}
    status['classes'][j['class']] = cls
    status['jobs'] = [x for x in status['jobs'] if x['id'] != j['id']] + [
        {'id': j['id'], 'name': j['name'], 'icon': False, 'class': j['class'], 'maxStat': j['maxStat'], 'maxAspd': j['maxAspd'],
         'upper': False, 'traits': j['traits'], 'estimated': True}]
    consts['jobs'][str(j['id'])] = {'mapid': j['mapid'], 'baseJob': j['baseJob'], 'baseClass': j['baseClass'], 'upper': 0}
    consts['constants'][f"Job_{j['class']}"] = j['id']
    consts['constants'][f"EAJ_{j['class'].upper()}"] = j['mapid']
    skills['tree'][j['class']] = {'inherit': j['inherit'], 'skills': []}

# ---------------------------------------------------------------- skills
STATF = {'int': 'int_'}
ALTSC = {('enrage', 'Werewolf'): 'SC_ENRAGE_WOLF', ('enrage', 'Wereraptor'): 'SC_ENRAGE_RAPTOR', ('enrage', None): 'SC_ENRAGE_WOLF',
         ('madness', None): 'SC_MADNESS'}
TRUTH = {'Water': 'SC_TRUTH_OF_ICE', 'Wind': 'SC_TRUTH_OF_WIND', 'Earth': 'SC_TRUTH_OF_EARTH'}


def chain(var, vals):
    parts = [f'if (skill_lv == {i + 1}) {var} = {v};' for i, v in enumerate(vals) if v is not None]
    return '\n\t' + ' else '.join(parts) if parts else ''


def ratio_code(r):
    code = 'var base = 0;' + chain('base', r['ratio'])
    for lab, vals in (r.get('alt') or {}).items():
        sc = TRUTH.get(r.get('ele')) if lab == 'truth' else ALTSC.get((lab, r.get('form'))) or ALTSC.get((lab, None))
        if sc:
            cond = f'SC.getSCE({sc})' + (' || SC.getSCE(SC_ALPHA_PHASE)' if sc == 'SC_MADNESS' else '')
            code += f'\n\tif ({cond}) {{' + chain('base', vals) + '\n\t}'
    code += '\n\tskillratio += -100 + base;'
    if r.get('skillBonus') and r['skillBonus'][0].isupper():
        code += f"\n\tskillratio += {r['skillBonus'][1]} * pc_checkskill(SD, {r['skillBonus'][0]});"
    truth = TRUTH.get(r.get('ele'))
    scaled = ''
    if r.get('stat'):
        scaled += f"skillratio += {r['coef']} * S.{STATF.get(r['stat'], r['stat'])}; "
    if r.get('baseLvScale'):
        scaled += 'RE_LVL_DMOD(100); '
    if scaled:
        if (r.get('truthScale') or r.get('statOnlyIn') == 'truth') and truth:
            code += f'\n\tif (SC.getSCE({truth})) {{ {scaled}}}'
        else:
            code += '\n\t' + scaled.strip()
    hits = r.get('hits', 1) or 1
    if r.get('truthHits') and truth:          # more hits in Truth: damage per cast scales (the sim keeps the skill's hit count)
        code += f"\n\tif (SC.getSCE({truth})) skillratio = skillratio * {r['truthHits']} / {hits};"
    if r.get('apexDmg') or r.get('apexHits'):
        code += f"\n\tif (SC.getSCE(SC_APEX_PHASE)) skillratio = skillratio * {100 + r.get('apexDmg', 0)} / 100 * {r.get('apexHits', hits)} / {hits};"
    if r.get('madnessHits'):
        mh = r['madnessHits']
        code += '\n\tvar mad = SC.getSCE(SC_MADNESS); var st = 0; if (mad) st = mad.val1; if (SC.getSCE(SC_ALPHA_PHASE)) st = 3;'
        for stg in sorted(mh, reverse=True):
            code += f"\n\tif (st >= {stg}) {{ skillratio = skillratio * {mh[stg]} / {hits}; }}" + (' else' if stg != min(mh) else '')
        code = code.replace('} else\n\tif', '} else if')
    return code


n_att = 0
for a, r in sk.items():
    skills['names'][a] = [r['name'], 'Passive' if r.get('kind') == 'Passive' else ('Attack' if r.get('type') else 'Self')]
    if r.get('type') and r.get('ratio'):
        rec = {'id': r['id'], 'name': r['name'], 'type': r['type'], 'maxLv': r['maxLv'], 'ele': r.get('ele') or 'Weapon',
               'hits': r.get('hits', 1), 'range': 1 if r.get('range') == 'melee' else 9, 'flags': [], 'ratio': ratio_code(r),
               'kro': {'coefSrc': r.get('coefSrc'), 'form': r.get('form')}}
        for k_src, k in (('varCast', 'cast'), ('fixedCast', 'fixedCast'), ('gcd', 'delay'), ('cooldown', 'cooldown')):
            if r.get(k_src) and any(r[k_src]):
                rec[k] = r[k_src]
        skills['skills'][a] = rec
        n_att += 1
    job = r.get('job')
    if job and job in skills['tree'] and not a.endswith(('_S', '_ATK', '_TARGET')) and r.get('maxLv') and not r.get('noDesc'):
        req = [x for x in (r.get('req') or []) if isinstance(x[0], str) and x[0].isupper()]
        row = [a, r['maxLv']] + ([req, 0] if req else [])
        skills['tree'][job]['skills'] = [x for x in skills['tree'][job]['skills'] if x[0] != a] + [row]

# ---------------------------------------------------------------- buffs / forms / passives (calc/index.js runs the scripts)
kb = json.load(open(os.path.join(here, 'kro_buffs.json'), encoding='utf-8'))
sc = json.load(open(P('sc.json'), encoding='utf-8'))
SZ = (('small', 'Size_Small'), ('medium', 'Size_Medium'), ('large', 'Size_Large'))
for a, b in kb['buffs'].items():
    script = b.get('script', '')
    t = b.get('sizeTable')
    if t:                                  # form passive with a per-level size table (Wolf / Raptorial Instinct)
        for i in range(len(t['small'])):
            script += f' if (getskilllv("{t["skill"]}") == {i + 1}) {{ ' + ' '.join(
                f'bonus2 bAddSize,{c},{t[k][i]};' for k, c in SZ) + ' }'
    sc['buffs'][a] = {'sc': b['sc'], 'name': b['name'], 'maxLv': b['maxLv'], 'kind': b['kind'], 'target': 'Self', 'effect': 'kro',
                      'script': script.strip(), **({'form': b['form']} if b.get('form') else {})}
    sc['skillMax'][a] = b['maxLv']
sc['kroPassives'] = kb['passives']
json.dump(sc, open(P('sc.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

for n, obj in (('status.json', status), ('skills.json', skills), ('constants.json', consts)):
    json.dump(obj, open(P(n), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('jobs', len(spec['jobs']), '| attack skills', n_att, '| tree rows',
      {j: len(skills['tree'][j]['skills']) for j in ('Druid', 'Karnos', 'Alitea')})
