// 고를 수 있는 코스: 공통 규칙(course.json) 위에 코스마다 다른 값(courses.json의 rules)을 덮어쓴다. three.js 없음.
export function buildCourseConfig(base, entry) {
  for (const key of Object.keys(entry.rules)) if (!(key in base)) throw new Error(`코스 ${entry.id}: 모르는 항목 ${key}`);
  const cfg = { ...base, ...entry.rules, id: entry.id };
  for (const key of ['collapse', 'jump', 'checkpoint', 'stars']) cfg[key] = { ...base[key], ...entry.rules[key] };
  return cfg;
}

// 연출이 일어나는 거리 범위: 추가 코스는 구간 위치에서 셈해 낸다 (courses.json의 look.vfx에 적힌 값이 먼저)
export function buildCourseVfx(base, entry, cfg, isDefault) {
  const own = entry.look.vfx || {};
  if (isDefault) return { ...base, ...own };
  const at = (i) => cfg.sections[i].startM;
  return {
    ...base,
    roadsideFire: { ...base.roadsideFire, fromM: at(2) - 20, toM: at(3) + 20 },
    roadsideBlast: { ...base.roadsideBlast, fromM: at(2) + 30, toM: at(3) - 30 },
    ruins: { ...base.ruins, zones: base.ruins.zones.map((z, i) => ({ ...z, fromM: [380, at(1), at(2)][i], toM: [at(1), at(2), at(3) + 20][i] })) },
    ...own,
  };
}
