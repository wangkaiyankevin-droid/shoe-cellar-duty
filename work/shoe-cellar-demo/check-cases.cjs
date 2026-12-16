"use strict";

const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { runInNewContext } = require("node:vm");
const deductions = require("./deductions.json");

const window = {};
runInNewContext(readFileSync(join(__dirname, "cases.js"), "utf8"), { window });
const { SHOE_CASES: cases, SHOE_SHIFTS: shifts, SHOE_RETURN_VISITS: returns } = window;
const visitors = new Map(cases.map(visitor => [visitor.id, visitor]));
const order = [
  ["two-stops", "lifted-edge", "last-parcel", "exhibit-caption", "two-clocks", "sales-floor", "shared-antenna", "hotel-in-ten"],
  ["lifted-edge", "two-stops", "exhibit-caption", "misprinted-tag", "shared-antenna", "two-clocks", "which-end", "weather-contact"],
];
const denySlots = [[2, 6, 8], [1, 4, 7]];
const questionSources = new Set(["intro", "appearance", "resume", "logins", "prompt"]);
const hasText = value => typeof value === "string" && value.trim().length > 0;

function checkVisit(visit, day, arrival, label) {
  const { appearance, resume, prompts, logins, questions, deduction } = visit;
  assert([visit.intro, visit.detail, visit.reaction.allow, visit.reaction.deny].every(hasText), label + " 缺少访客台词或近看描述");
  assert(appearance.replace(/[^\p{Script=Han}]/gu, "").length >= 100, label + " 外貌描述不足一百字");
  for (const kind of ["work", "education"]) {
    const entries = resume.filter(row => row.kind === kind);
    const fields = kind === "work" ? ["title", "location"] : ["school", "major", "location"];
    assert(entries.length && entries.every(row => fields.every(key => hasText(row[key]))), label + " 履历不完整 " + kind);
  }

  for (const records of [logins, prompts]) {
    let previous = "";
    for (const { at } of records) {
      assert.match(at, /^11-(?:0[1-9]|[12]\d|30) (?:[01]\d|2[0-3]):[0-5]\d$/, label + " 时间格式错误");
      assert(at >= previous && at <= day + " " + arrival, label + " 记录时间异常 " + at);
      previous = at;
    }
  }
  assert(prompts.length >= 3 && prompts.length <= 10, label + " Claude 提问数量越界");
  for (const { text } of prompts) {
    const count = Array.from(text.trim()).length;
    assert(count >= 10 && count <= 50, label + " Claude 提问长度越界 " + count);
  }
  const current = prompts.filter(prompt => prompt.current);
  assert.equal(current.length, 1, label + " 当次提问须唯一");
  const { at, account } = current[0];
  assert(at.startsWith(day) && hasText(account) && logins.some(login => login.at === at && login.device === account),
    label + " 当次提问与当晚登录的时间或设备不符");

  assert(questions.length && questions.some(q => hasText(q.reveal) && hasText(q.revealTitle)), label + " 缺少追问线索");
  for (const q of questions) {
    assert(questionSources.has(q.source) && hasText(q.question) && hasText(q.answer), label + " 追问不可达 " + q.source);
  }
  assert(deduction && [deduction.prompt, deduction.reason, deduction.hint].every(hasText), label + " 缺少核证题或解答");
  const { options, correct } = deduction;
  assert(options.length === 3 && options.every(hasText) && new Set(options.map(option => option.trim())).size === 3,
    label + " 核证选项须为三个不同的选项");
  assert(Number.isInteger(correct) && correct >= 0 && correct < options.length, label + " 核证答案越界");
}

assert.equal(visitors.size, cases.length, "访客编号重复");
assert.equal(shifts.length, 2, "应有两班");
const repeats = order[1].filter(id => order[0].includes(id));
assert.deepEqual(Object.keys(returns).sort(), repeats.sort(), "回访名单与两班交集不符");
shifts.forEach((shift, night) => {
  assert.deepEqual(Array.from(shift, slot => slot[1]), order[night], "出场顺序错误");
  shift.forEach(([arrival, id], index) => {
    const label = `第 ${night + 1} 班第 ${index + 1} 位（${id}）`;
    assert.match(arrival, /^(?:[01]\d|2[0-3]):[0-5]\d$/, label + " 到访时间格式错误");
    assert(index === 0 || shift[index - 1][0] < arrival, label + " 到访时间倒退或重复");
    const original = visitors.get(id);
    assert(original, label + " 缺少原始档案");
    const visit = { ...original, deduction: deductions[id], ...(night === 1 ? returns[id] : {}) };
    assert.equal(visit.cn, denySlots[night].includes(index + 1), label + " 判定与班表不符");
    const extra = window.SHOE_FOLLOWUPS[night][id];
    assert(extra?.length === 2 && extra.every(hasText), label + " 缺少凭据追问");
    checkVisit(visit, night === 0 ? "11-19" : "11-20", arrival, label);
    if (night === 1 && returns[id]) {
      const greetings = window.SHOE_RECOLLECTIONS[id];
      assert(greetings?.length === 2 && greetings.every(hasText) && greetings[0] !== greetings[1], label + " 缺少上班回应");
      for (const field of ["intro", "questions", "verification", "prompts", "evidence"]) {
        assert.notDeepEqual(visit[field], original[field], label + " 回访仍在使用前一晚的 " + field);
      }
      assert.notEqual(visit.deduction.prompt, deductions[id].prompt, label + " 回访沿用了原核证题");
    }
  });
});
console.log("两班共 16 次接待均通过检查，含 5 起回访新案。");
