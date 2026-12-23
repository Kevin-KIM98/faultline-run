// 고를 수 있는 코스: 공통 규칙(course.json) 위에 코스마다 다른 값(courses.json의 rules)을 덮어쓴다. three.js 없음.
export function buildCourseConfig(base, entry) {
  for (const key of Object.keys(entry.rules)) if (!(key in base)) throw new Error(`코스 ${entry.id}: 모르는 항목 ${key}`);
  const cfg = { ...base, ...entry.rules, id: entry.id };
  for (const key of ['collapse', 'jump', 'checkpoint', 'stars']) cfg[key] = { ...base[key], ...entry.rules[key] };
  return cfg;
}
