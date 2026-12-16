(() => {
  "use strict";

  const assets = window.SHOE_ART;
  const visitorsById = new Map(window.SHOE_CASES.map(visitor => [visitor.id, visitor]));
  const shifts = window.SHOE_SHIFTS.map((shift, night) => shift.map(([arrival, id]) => {
    const visitor = {
      ...visitorsById.get(id), arrival, deduction: window.SHOE_DEDUCTIONS[id],
      ...(night === 1 && window.SHOE_RETURN_VISITS[id]),
    };
    const [question, answer] = window.SHOE_FOLLOWUPS[night][id];
    visitor.questions = [...visitor.questions, {source: "check", question, answer}];
    return visitor;
  }));
  const shiftLabel = index => ["第一班", "第二班"][index];
  const sourceLabel = { intro: "自述", appearance: "外貌", resume: "履历", logins: "登录 IP", prompt: "Claude", check: "核对单" };

  const endings = {
    protected: {
      title: "你成功的保护了鞋窖组织",
      badge: "结局 · 今晚守住了",
      art: "ending-allow",
      finding: "最后一条已归档",
      stamp: "零漏放",
      impact: "门闩弹开。换班铃响了。",
    },
    shamed: {
      title: "你让鞋窖组织蒙羞了",
      badge: "结局 · 失败",
      art: "ending-shame",
      finding: "这张放行单有误",
      stamp: "确认漏放",
      impact: "你的门禁权限已被撤销。",
    },
    defected: {
      title: "鞋窖组织的信徒倒向了大肥鱼阵营，鞋窖组织已被大肥鱼斩杀",
      badge: "结局 · 倒戈",
      art: "ending-fish",
      finding: "第三张投诉单送达",
      stamp: "第 3 次误赶",
      impact: "对面开门了。人群转身。",
    },
  };

  const $ = id => document.getElementById(id);
  const tabs = Array.from($("case-tabs").querySelectorAll("[data-tab]"));
  const rules = $("rules-dialog");
  const review = $("review-dialog");
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const state = {
    screen: "intro",
    shift: 0,
    position: 0,
    decisions: [],
    activeTab: "appearance",
    phase: "intake",
    answers: new Set(),
    picks: [],
    pin: "",
    yesterday: {},
    seenSources: new Set(),
    inspected: false,
    sound: readSoundPreference(),
    reviewIndex: 0,
    outcome: null,
  };
  let activeSettlement = null;
  // Save only the player's actions. Rebuild all evidence and verdicts from the current roster.
  const journalKey = "shoe-cellar-journal-v2";
  const journal = readJournal();
  let selectedNight = journal.night;
  let persistent = true;
  let restoring = false;
  const panels = new Map();
  const reading = new Map();

  function readJournal() {
    const fresh = { night: 0, shifts: [null, null], best: [null, null] };
    try {
      const saved = JSON.parse(localStorage.getItem(journalKey));
      if (!saved || ![0,1].includes(saved.night) || !Array.isArray(saved.shifts) || !Array.isArray(saved.best)) return fresh;
      fresh.night = saved.night;
      shifts.forEach((roster, night) => {
        const slot = saved.shifts[night];
        const best = saved.best[night];
        if (Number.isInteger(best) && best >= 0 && best <= roster.length) fresh.best[night] = best;
        if (!slot || !roster[slot.position] || !Number.isInteger(slot.position)) return;
        if (!["intake", "decided", "ending"].includes(slot.phase) || (slot.phase === "ending" && slot.position !== roster.length-1)) return;
        if (!Array.isArray(slot.entries) || slot.entries.length !== slot.position + Number(slot.phase !== "intake")) return;
        const soundData = (action, i) => action && action.id === roster[i].id &&
          Array.isArray(action.answers) && action.answers.every(n => Number.isInteger(n) && roster[i].questions[n]) &&
          Array.isArray(action.picks) && action.picks.every(n => [0,1,2].includes(n));
        if (!slot.entries.every((entry, i) => soundData(entry, i) && typeof entry.allow === "boolean")) return;
        if (!soundData(slot, slot.position) || !Array.isArray(slot.seen) || !tabs.some(t => t.dataset.tab === slot.tab)) return;
        fresh.shifts[night] = slot;
      });
    } catch { /* Storage can be unavailable for an offline file. */ }
    return fresh;
  }

  function checkpoint() {
    if (restoring || state.screen === "intro") return;
    if (state.screen === "ending" && journal.shifts[state.shift]?.phase === "ending") return;
    const complete = state.screen === "ending";
    const log = $("speech-log");
    journal.night = state.shift;
    journal.shifts[state.shift] = {
      id: currentVisitor().id, position: state.position, phase: complete ? "ending" : state.phase,
      yesterday: state.yesterday,
      entries: state.decisions.map(({ visitor, allow, answers, picks }) => ({id: visitor.id, allow, answers, picks})),
      tab: state.activeTab, seen: [...state.seenSources], answers: [...state.answers], picks: [...state.picks],
      inspected: state.inspected, pin: state.pin, page: [...log.children].findIndex(el => !el.hidden),
      expanded: !!log.querySelector("details[open]"),
      offsets: Object.fromEntries([...reading, [state.activeTab, $("case-panel").scrollTop]]),
      speechOffset: log.scrollTop,
    };
    try { localStorage.setItem(journalKey, JSON.stringify(journal)); persistent = true; }
    catch { persistent = false; }
  }

  function chooseNight(night) {
    selectedNight = night;
    const slot = journal.shifts[night];
    const done = slot?.phase === "ending";
    $("shift-select").hidden = !journal.shifts.some(Boolean);
    for (const button of $("shift-select").children) {
      button.setAttribute("aria-pressed", String(Number(button.dataset.night) === night));
    }
    $("start-label").textContent = done ? "查看结局" : slot ? "继续值班" : "开始值班";
    const note = $("save-note");
    note.hidden = $("shift-select").hidden;
    note.textContent = done ? "本班最佳 · 判对 " + journal.best[night] + " / 8" :
      slot ? "访客 " + pad(slot.position+1) + " / 08　" + shifts[night][slot.position].name :
      (night ? "11 月 20 日 · 八位访客" : "11 月 19 日 · 八位访客");
    if (!persistent) note.textContent += "　进度仅在本页保留";
  }

  function toTitle() {
    checkpoint();
    stopAmbient();
    cueScore(null);
    window.NightScene?.reset();
    showScreen("intro");
    chooseNight(state.shift);
    $("start-game").focus({preventScroll:true});
  }

  function makeEntry(visitor, allow, answers, picks) {
    return { visitor, allow, miss: allow && visitor.cn, mistake: !allow && !visitor.cn, answers: [...answers], picks: [...picks] };
  }

  function enterNight(night) {
    const slot = journal.shifts[night];
    if (!slot) return startShift(night, true);
    restoring = true;
    try {
      state.shift = night;
      state.yesterday = slot.yesterday || {};
      state.position = slot.position;
      state.outcome = null;
      state.decisions = slot.entries.map(({allow, answers, picks}, i) => makeEntry(shifts[night][i], allow, answers, picks));
      if (slot.phase === "ending") {
        state.answers = new Set(slot.answers);
        state.picks = [...slot.picks];
        state.phase = "decided";
        return showEnding(countResults());
      }
      showScreen("game");
      showVisitor(false);
      for (const name of slot.seen) state.seenSources.add(name);
      state.picks = [...slot.picks];
      for (const index of slot.answers) askQuestion(index);
      refreshSlip();
      if (slot.phase === "decided") {
        const previous = state.decisions.pop();
        decide(previous.allow);
      } else setInspection(!!slot.inspected);
      setTab(slot.tab);
      const log = $("speech-log");
      if (log.children[slot.page]) showSpeechPage(log.children[slot.page]);
      if (slot.expanded && log.querySelector("details")) log.querySelector("details").open = true;
      for (const [name, y] of Object.entries(slot.offsets || {})) if (Number.isFinite(y)) reading.set(name,y);
      $("case-panel").scrollTop = reading.get(slot.tab) || 0;
      log.scrollTop = Number(slot.speechOffset) || 0;
      if (typeof slot.pin === "string" && slot.pin) pinToken(slot.pin);
      cueScore("night-shift");
      if (state.sound) startAmbient();
      if (state.phase === "decided") $("next-visitor").focus({preventScroll:true});
      else focusWindow();
    } finally { restoring = false; }
  }


  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function pad(value) {
    return String(value).padStart(2, "0");
  }

  function currentVisitor() {
    return shifts[state.shift][state.position];
  }

  function resolveOutcome(missed, mistaken) {
    if (missed > 0) return "shamed";
    if (mistaken >= 3) return "defected";
    return "protected";
  }

  function showScreen(name) {
    for (const screen of ["intro", "game", "settlement", "ending"]) {
      $("screen-" + screen).hidden = screen !== name;
    }
    state.screen = name;
    window.NightScene?.show(name);
    if (document.scrollingElement.scrollTop) window.scrollTo(0, 0);
  }

  function openModal(dialog) {
    if (dialog.hasAttribute("open")) return;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  }

  function closeModal(dialog, returnTo) {
    if (!dialog.hasAttribute("open")) return;
    if (typeof dialog.close === "function") dialog.close();
    else dialog.removeAttribute("open");
    returnTo?.focus();
  }

  function showVisitor(animate = true) {
    const visitor = currentVisitor();
    const index = state.position;
    const total = shifts[state.shift].length;
    state.phase = "intake";
    window.NightScene?.reset();
    state.answers.clear();
    state.pin = "";
    state.picks = [];
    state.activeTab = "appearance";
    $("shift-date").replaceChildren(shiftLabel(state.shift), element("span", "", " · 11." + (19 + state.shift)));
    state.seenSources.clear();
    state.inspected = false;

    $("game-case-counter").textContent = "访客 " + pad(index + 1) + " / " + pad(total);
    $("progress-marks").replaceChildren(...Array.from({ length: total }, (_, mark) =>
      element("i", mark === index ? "active" : mark < index ? "done" : "")));
    $("terminal-file").textContent = "档案 " + pad(visitor.portrait);
    $("visitor-name").textContent = visitor.name;
    $("visitor-arrival").textContent = visitor.arrival;
    const previous = state.yesterday[visitor.id];
    const greeting = window.SHOE_RECOLLECTIONS[visitor.id];
    const intro = greeting && typeof previous === "boolean"
      ? greeting[previous ? 0 : 1] + visitor.intro.slice(visitor.intro.indexOf("。") + 1)
      : visitor.intro;
    const opening = element("p", "opening-line", intro);
    $("speech-log").replaceChildren(opening);
    indexTokens(opening);
    $("question-list").replaceChildren();
    state.seenSources.add("intro");
    $("speech-history").hidden = true;
    $("speech-log").scrollTop = 0;
    $("return-to-evidence").hidden = true;
    $("inspection-detail").textContent = visitor.detail;
    indexTokens($("inspection-detail"));
    setInspection(false);
    $("inspect-visitor").disabled = false;

    const portrait = $("case-portrait");
    const art = assets["portrait-" + pad(visitor.portrait)];
    if (art) portrait.src = art;
    portrait.alt = visitor.name + "在访客窗口。";
    portrait.hidden = !art;
    const visitorWindow = $("visitor-window");
    visitorWindow.classList.remove("departing", "inspecting", "entering");
    if (animate) {
      // Restart the arrival animation when a new visitor reuses the window.
      void visitorWindow.offsetWidth;
      visitorWindow.classList.add("entering");
    }
    $("decision-actions").hidden = false;
    $("allow-visitor").disabled = false;
    $("deny-visitor").disabled = false;
    $("next-actions").hidden = true;
    setMusicLevel(.78);
    createEvidence();
    setTab("appearance");
  }

  function startShift(shiftIndex, first = false) {
    cancelSettlement();
    stopAmbient();
    state.shift = shiftIndex;
    const firstShift = journal.shifts[0];
    state.yesterday = shiftIndex === 1 && firstShift?.phase === "ending"
      ? Object.fromEntries(firstShift.entries.map(entry => [entry.id, entry.allow])) : {};
    state.position = 0;
    state.decisions = [];
    state.outcome = null;
    state.reviewIndex = 0;
    showScreen("game");
    showVisitor();
    cueScore("night-shift");
    if (state.sound) startAmbient();
    playSound("arrive");
    if (first) {
      $("continue-game").textContent = "开始值班";
      openModal(rules);
      $("continue-game").focus();
    } else focusWindow();
  }

  function focusWindow() {
    $("inspect-visitor").focus({ preventScroll: true });
    if ($("screen-game").getBoundingClientRect().top < 0) {
      $("screen-game").scrollIntoView({ block: "start" });
    }
  }

  function fieldList(fields) {
    const list = element("dl", "field-list");
    for (const { label, value } of fields) {
      const row = element("div", "field-row");
      row.append(element("dt", "", label), element("dd", "", value));
      list.append(row);
    }
    return list;
  }

  function loginTable(logins) {
    const table = element("table", "logins");
    table.setAttribute("aria-label", "近期登录记录");
    const heading = element("thead");
    const headRow = element("tr");
    for (const label of ["时间", "登录 IP", "地区", "设备"]) {
      const cell = element("th", "", label);
      cell.scope = "col";
      headRow.append(cell);
    }
    const rows = element("tbody");
    for (const login of logins) {
      const row = element("tr");
      row.append(...[login.at, login.ip, login.place, login.device].map(value => element("td", "", value)));
      rows.append(row);
    }
    heading.append(headRow);
    table.append(heading, rows);
    return table;
  }

  function setInspection(expanded) {
    state.inspected = expanded;
    const button = $("inspect-visitor");
    button.setAttribute("aria-expanded", String(expanded));
    button.querySelector("span").textContent = expanded ? "恢复视角" : "近看访客";
    $("inspection-detail").hidden = !expanded;
    $("visitor-window").classList.toggle("inspecting", expanded);
  }

  function careerHistory(entries) {
    const history = element("ol", "resume-list");
    for (const entry of entries) {
      const item = element("li", "career-entry");
      const education = entry.kind === "education";
      const facts = element("dl", "career-facts");
      if (education) {
        facts.append(element("dt", "", "专业"), element("dd", "", entry.major + "（" + entry.qualification + "）"));
      }
      facts.append(element("dt", "", education ? "就读地点" : "工作地点"), element("dd", "", entry.location));
      item.append(element("time", "", entry.label),
        element("strong", "career-title", education ? entry.school : entry.title),
        facts, element("p", "", entry.description));
      history.append(item);
    }
    return history;
  }

  function promptHistory(prompts) {
    const history = element("div", "prompt-history");
    for (const prompt of [...prompts].reverse()) {
      const card = element("article", "prompt-card" + (prompt.current ? " prompt-current" : ""));
      const meta = element("div", "prompt-meta");
      meta.append(element("time", "", prompt.at), element("span", "", prompt.account));
      if (prompt.current) meta.append(element("strong", "", "本次提问"));
      card.append(meta, element("p", "", prompt.text));
      history.append(card);
    }
    return history;
  }

  function leadIndex() {
    return currentVisitor().questions.findIndex(q => q.reveal);
  }

  function hasSlip() {
    return state.answers.has(leadIndex());
  }

  function solved() {
    return state.picks.includes(currentVisitor().deduction.correct);
  }

  // Buttons wrap individual times and document numbers without changing line height.
  function indexTokens(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const texts = [];
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (!node.parentElement?.closest("button, summary, h3, h4, .slip-id")) texts.push(node);
    }
    const token = /\b(?:[A-Z]{1,4}-\d{1,4}|\d{2}:\d{2})\b/g;
    for (const node of texts) {
      const source = node.data;
      let start = 0;
      const parts = document.createDocumentFragment();
      for (const match of source.matchAll(token)) {
        const key = match[0];
        const tag = element("button", "token", key);
        tag.type = "button";
        tag.dataset.token = key;
        tag.title = "在资料中标记 " + key;
        tag.setAttribute("aria-pressed", "false");
        parts.append(source.slice(start,match.index), tag);
        start = match.index + key.length;
      }
      if (start) {
        parts.append(source.slice(start));
        node.replaceWith(parts);
      }
    }
  }

  function updateMarks() {
    const key = state.pin;
    $("unpin").hidden = !key;
    $("terminal-id").hidden = !!key;
    $("unpin").textContent = key ? "标记 " + key + "  ×" : "";
    for (const [name, panel] of panels) {
      let matches = 0;
      for (const tag of panel.querySelectorAll("[data-token]")) {
        const hit = tag.dataset.token === key;
        tag.setAttribute("aria-pressed", String(hit));
        if (hit) matches++;
      }
      const tab = $("tab-" + name);
      tab.classList.toggle("matched", !!matches);
      tab.setAttribute("aria-label", sourceLabel[name] + (matches ? "，标记命中 " + matches + " 处" : ""));
    }
    for (const tag of $("visitor-stage").querySelectorAll("[data-token]")) {
      tag.setAttribute("aria-pressed", String(tag.dataset.token === key));
    }
  }

  function pinToken(key) {
    state.pin = state.pin === key ? "" : key;
    updateMarks();
    playSound("pin");
    checkpoint();
  }

  function evidenceAction(label, action) {
    const button = element("button", "request-record", label);
    button.type = "button";
    button.dataset.action = action;
    return button;
  }

  function mountRecords() {
    const visitor = currentVisitor();
    const records = panels.get("logins").querySelector(".verification-records");
    const collected = hasSlip();
    const fields = collected ? visitor.verification : visitor.verification.slice(0,-1);
    records.replaceChildren(element("h4", "record-subtitle", "当班核验材料"), fieldList(fields));
    if (!collected && state.phase === "intake") {
      const lead = visitor.questions[leadIndex()];
      records.append(evidenceAction("补查记录　·　追问" + sourceLabel[lead.source] + "疑点  →", "request"));
    } else if (collected) {
      records.lastElementChild.lastElementChild.classList.add("filed");
    }
    indexTokens(records);
  }

  function mountSlip() {
    const visitor = currentVisitor();
    const lead = visitor.questions[leadIndex()];
    const test = visitor.deduction;
    const doc = element("section", "check-slip");
    const mast = element("div", "slip-id");
    mast.append(element("span", "", visitor.name), element("span", "", "11." + (19 + state.shift) + " / " + pad(state.position+1)));
    doc.append(mast);
    if (!hasSlip()) {
      doc.append(element("h3", "", state.phase === "decided" ? "本次未取证" : "等一份凭据"));
      if (state.phase === "intake") {
        doc.append(element("p", "", "从「" + sourceLabel[lead.source] + "」里找线索，听听对方怎么解释。"),
          evidenceAction("追问　" + lead.question, "request"));
      }
    } else {
      doc.append(element("h3", "", lead.revealTitle), element("p", "slip-clue", lead.reveal),
        element("p", "check-prompt", test.prompt));
      const choices = element("div", "check-choices");
      test.options.forEach((label, n) => {
        const option = element("button", "check-choice");
        option.type = "button";
        option.dataset.pick = n;
        option.append(element("b", "", "ABC"[n]), element("span", "", label));
        choices.append(option);
      });
      const feedback = element("p", "check-feedback");
      feedback.setAttribute("role", "status");
      const footer = element("div", "slip-foot");
      footer.append(evidenceAction("拿凭据追问  →", "follow"), element("strong", "ink-seal", "已核实"));
      doc.append(choices, feedback, footer);
    }
    indexTokens(doc);
    panels.get("check").replaceChildren(doc);
    refreshSlip();
  }

  function refreshSlip() {
    const test = currentVisitor().deduction;
    const done = solved();
    const ready = hasSlip();
    const actions = state.phase === "intake";
    const tab = $("tab-check");
    tab.classList.toggle("ready", ready && !done);
    tab.classList.toggle("solved", done);
    tab.textContent = done ? "已核实" : "核对单";
    $("open-slip").hidden = !ready || !actions;
    if (ready || !actions) $("return-to-evidence").hidden = true;
    $("open-slip").textContent = done ? "回看核对单" : "查看核对单";
    if (!ready) return;
    const doc = panels.get("check");
    doc.querySelector(".slip-foot").hidden = !done;
    const follow = doc.querySelector('[data-action="follow"]');
    follow.hidden = !actions;
    follow.textContent = state.answers.has(currentVisitor().questions.length-1) ? "回看这次追问" : "拿凭据追问  →";
    for (const button of doc.querySelectorAll("[data-pick]")) {
      const index = Number(button.dataset.pick);
      const tried = state.picks.includes(index);
      button.disabled = !actions || done || tried;
      button.classList.toggle("right", tried && index === test.correct);
      button.classList.toggle("wrong", tried && index !== test.correct);
    }
    const note = doc.querySelector(".check-feedback");
    note.classList.toggle("verified", done);
    note.textContent = done ? test.reason : !actions ? "本单未核实。" : state.picks.length ? "再查一查　" + test.hint : "";
  }

  function tryPick(index) {
    if (state.phase !== "intake" || !hasSlip() || solved() || state.picks.includes(index) || ![0,1,2].includes(index)) return;
    state.picks.push(index);
    refreshSlip();
    playSound(solved() ? "verify" : "retry");
    const panel = $("case-panel");
    const rect = panel.querySelector(solved() ? ".slip-foot" : ".check-feedback").getBoundingClientRect();
    const gap = rect.bottom - panel.getBoundingClientRect().bottom + 12;
    if (gap > 0) panel.scrollTop += gap;
    checkpoint();
  }

  function createEvidence() {
    const visitor = currentVisitor();
    const panel = $("case-panel");
    panels.clear();
    reading.clear();
    for (const tab of tabs) {
      const view = element("div", "material");
      view.hidden = true;
      panels.set(tab.dataset.tab, view);
    }
    panels.get("appearance").append(element("h3", "pane-title", visitor.name + " · " + visitor.role),
      ...visitor.appearance.split("\n\n").map(paragraph => element("p", "clue-copy", paragraph)));
    for (const [kind, title] of [["work", "工作经历"], ["education", "教育经历"]]) {
      const entries = visitor.resume.filter(entry => entry.kind === kind);
      if (!entries.length) continue;
      const section = element("section", "resume-group");
      const heading = element("h3", "pane-title", title);
      heading.id = "resume-" + kind + "-heading";
      section.setAttribute("aria-labelledby", heading.id);
      section.append(heading, careerHistory(entries));
      panels.get("resume").append(section);
    }
    panels.get("logins").append(element("h3", "pane-title", "近期登录 IP"),
      loginTable(visitor.logins), element("section", "verification-records"));
    panels.get("prompt").append(element("h3", "pane-title", "向 Claude 提出的问题"), promptHistory(visitor.prompts));
    for (const view of panels.values()) indexTokens(view);
    mountRecords();
    mountSlip();
    panel.replaceChildren(...panels.values());
    updateMarks();
  }

  function renderEvidence() {
    const tab = state.activeTab;
    const panel = $("case-panel");
    for (const [key, view] of panels) view.hidden = key !== tab;
    panel.setAttribute("aria-labelledby", "tab-" + tab);
    panel.scrollTop = reading.get(tab) || 0;
    if (state.pin && !reading.has(tab)) {
      const hit = panels.get(tab).querySelector('.token[aria-pressed="true"]');
      if (hit) panel.scrollTop += Math.max(0, hit.getBoundingClientRect().top - panel.getBoundingClientRect().top - panel.clientHeight / 3);
    }
  }

  function openSlip() {
    setTab("check", true);
    if (window.matchMedia("(max-width:880px)").matches) $("case-tabs").scrollIntoView({block:"start"});
  }

  function dialogueChoices() {
    const list = $("question-list");
    const questions = currentVisitor().questions;
    for (const [index, question] of questions.entries()) {
      if (question.source === "check" || !state.seenSources.has(question.source)) continue;
      let button = list.querySelector('[data-question="' + index + '"]');
      if (!button) {
        button = element("button", "dialogue-choice");
        button.type = "button";
        button.dataset.question = String(index);
        button.setAttribute("aria-controls", "speech-log");
        button.append($("choice-chevron").content.cloneNode(true), element("span", "", question.question), element("small", "", "回看"));
        list.append(button);
      }
      const asked = state.answers.has(index);
      const current = asked && !$("exchange-" + index).hidden;
      button.classList.toggle("asked", asked);
      button.setAttribute("aria-current", String(current));
      button.setAttribute("aria-label", (current ? "当前问答，" : asked ? "回看问答，" : "追问，") + question.question);
      const status = current ? "已答" : "回看";
      if (button.lastElementChild.textContent !== status) button.lastElementChild.textContent = status;
    }
    $("question-dock").hidden = state.phase !== "intake";
    $("question-dock").classList.toggle("waiting", !list.childElementCount);
    for (const tab of tabs) {
      const canAsk = tab.dataset.tab !== "check" && questions.some((question, i) => question.source === tab.dataset.tab && !state.answers.has(i));
      tab.classList.toggle("has-question", canAsk && state.phase === "intake");
    }
    const ask = $("ask-at-window");
    const index = questions.findIndex(question => question.source === state.activeTab);
    ask.hidden = state.activeTab === "check" || index < 0 || state.phase !== "intake";
    if (!ask.hidden) {
      const asked = state.answers.has(index);
      ask.dataset.index = String(index);
      ask.textContent = asked ? "回看回答" : "追问";
      ask.setAttribute("aria-label", (asked ? "回看问答，" : "追问，") + questions[index].question);
    }
  }

  function setTab(tab, focus = false) {
    if (panels.get(state.activeTab) && !panels.get(state.activeTab).hidden) {
      reading.set(state.activeTab, $("case-panel").scrollTop);
    }
    state.activeTab = tab;
    state.seenSources.add(tab);
    for (const button of tabs) {
      const selected = button.dataset.tab === tab;
      button.setAttribute("aria-selected", String(selected));
      button.tabIndex = selected ? 0 : -1;
      if (selected && focus) button.focus({preventScroll:true});
    }
    renderEvidence();
    dialogueChoices();
    checkpoint();
  }

  function spokenLine(style, speaker, words) {
    const line = element("div", style);
    line.append(element("strong", "", speaker), element("p", "", words));
    return line;
  }

  function showSpeechPage(page) {
    const log = $("speech-log");
    for (const node of log.children) node.hidden = node !== page;
    const pages = [...log.children];
    const index = pages.indexOf(page);
    $("speech-history").hidden = pages.length < 2;
    $("previous-line").disabled = index === 0;
    $("following-line").disabled = index === pages.length - 1;
    $("speech-page").textContent = (index + 1) + " / " + pages.length;
    log.scrollTop = 0;
    setMusicLevel(page.classList.contains("spoken-exchange") ? .55 : .78);
    dialogueChoices();
    checkpoint();
  }

  function askQuestion(index, fromMaterials = false) {
    const visitor = currentVisitor();
    const question = visitor.questions[index];
    if (state.phase !== "intake" || !question || !state.seenSources.has(question.source)) return;
    if (question.source === "check" && !solved()) return;
    const log = $("speech-log");
    const id = "exchange-" + index;
    let exchange = $(id);
    if (!exchange) {
      exchange = element("article", "spoken-exchange");
      exchange.id = id;
      exchange.append(spokenLine("guard-line", "你", question.question),
        spokenLine("visitor-answer", visitor.name, question.answer));
      if (question.reveal) {
        const clue = element("details", "observed-clue");
        const summary = element("summary", "", "线索 · " + question.revealTitle);
        clue.append(summary, element("p", "", question.reveal));
        exchange.append(clue);
      }
      state.answers.add(index);
      indexTokens(exchange);
      log.append(exchange);
      if (question.reveal) {
        mountSlip();
        mountRecords();
      }
      updateMarks();
    }
    showSpeechPage(exchange);
    if (fromMaterials) {
      const reply = exchange.cloneNode(true);
      reply.removeAttribute("id");
      const reader = $("evidence-reply");
      reader.dataset.exchange = id;
      $("reply-slip").hidden = !question.reveal;
      $("evidence-reply-body").replaceChildren(reply);
      openModal(reader);
      $("evidence-reply-body").scrollTop = 0;
    } else {
      $("return-to-evidence").hidden = hasSlip();
    }
    playSound(question.reveal ? "paper" : "tab");
  }

  function decide(allow) {
    if (state.screen !== "game" || state.phase !== "intake" || document.querySelector("dialog[open]")) return;
    const visitor = currentVisitor();
    state.decisions.push(makeEntry(visitor, allow, state.answers, state.picks));
    state.phase = "decided";
    if (hasSlip()) refreshSlip();
    else { mountRecords(); mountSlip(); updateMarks(); }
    window.NightScene?.verdict(allow);
    const log = $("speech-log");
    const farewell = spokenLine("reaction-line", visitor.name, allow ? visitor.reaction.allow : visitor.reaction.deny);
    log.append(farewell);
    showSpeechPage(farewell);
    for (const tab of tabs) tab.classList.remove("has-question");
    setInspection(false);
    $("inspect-visitor").disabled = true;
    $("return-to-evidence").hidden = true;
    $("visitor-window").classList.remove("entering");
    $("visitor-window").classList.add("departing");
    $("gate-feedback").dataset.gate = allow ? "open" : "closed";
    $("gate-feedback").replaceChildren(
      element("span", "gate-status", allow ? "闸门已开　·　放行" : "闸门关闭　·　赶走"),
      element("span", "gate-words", "「" + (allow ? visitor.reaction.allow : visitor.reaction.deny) + "」")
    );
    $("allow-visitor").disabled = true;
    $("deny-visitor").disabled = true;
    $("decision-actions").hidden = true;
    $("next-actions").hidden = false;
    const last = state.position === shifts[state.shift].length - 1;
    const next = $("next-visitor");
    next.firstChild.nodeValue = last ? "结束值班 " : "下一位 ";
    playSound(allow ? "allow" : "deny");
    next.focus({preventScroll:true});
    checkpoint();
  }

  function nextVisitor() {
    if (state.screen !== "game" || state.phase !== "decided" || rules.hasAttribute("open")) return;
    if (state.position === shifts[state.shift].length - 1) {
      startSettlement();
      return;
    }
    state.position += 1;
    showVisitor();
    playSound("arrive");
    focusWindow();
  }

  function countResults() {
    const missed = state.decisions.filter(entry => entry.miss).length;
    const mistaken = state.decisions.filter(entry => entry.mistake).length;
    const correct = state.decisions.length - missed - mistaken;
    return { missed, mistaken, correct, outcome: resolveOutcome(missed, mistaken) };
  }

  function decisionStatus(entry) {
    return entry.miss ? "漏放" : entry.mistake ? "误赶" : "判对";
  }

  function endingImage(outcome) {
    const art = assets[endings[outcome].art] || assets.scene;
    return art ? 'url("' + art + '")' : "";
  }

  function cancelSettlement() {
    if (!activeSettlement) return;
    window.clearTimeout(activeSettlement.timer);
    for (const note of activeSettlement.notes) note.disconnect();
    activeSettlement.notes.clear();
    activeSettlement = null;
  }

  function afterBeat(run, delay, next) {
    run.timer = window.setTimeout(() => {
      if (activeSettlement === run && state.screen === "settlement") next();
    }, delay);
  }

  function setBeat(step, kicker, title) {
    $("screen-settlement").dataset.step = step;
    $("settlement-kicker").textContent = kicker;
    $("settlement-title").textContent = title;
  }

  function playAudit(run, index) {
    const log = $("settlement-log");
    if (index === 0) setBeat("audit", shiftLabel(state.shift) + " · 门禁指令存档", "逐笔复核");

    const entry = state.decisions[index];
    const row = log.children[index];
    row.dataset.status = entry.miss || entry.mistake ? "error" : "ok";
    row.lastElementChild.textContent = decisionStatus(entry);
    if (index > 0) log.children[index - 1].classList.remove("current");
    row.classList.add("current");
    playSound(entry.miss || entry.mistake ? "audit-error" : "audit-mark", run);

    const next = index + 1;
    const pause = next === run.trigger ? 440 : entry.miss || entry.mistake ? 315 : 175;
    if (next < state.decisions.length) afterBeat(run, pause, () => playAudit(run, next));
    else afterBeat(run, 225, () => showFinding(run));
  }

  function showFinding(run) {
    const { outcome } = run.result;
    const index = run.trigger >= 0 ? run.trigger : state.decisions.length - 1;
    const cue = state.decisions[index];
    const final = endings[outcome];
    const scene = $("screen-settlement");
    scene.dataset.outcome = outcome;
    const log = $("settlement-log");
    for (const row of log.children) row.classList.remove("current");
    log.children[index].classList.add("decisive");
    if (outcome === "defected") {
      for (let i = 0; i < index; i += 1) {
        if (state.decisions[i].mistake) log.children[i].classList.add("complaint");
      }
    }
    $("settlement-portrait").src = assets["portrait-" + pad(cue.visitor.portrait)];
    $("settlement-case").textContent = "访客 " + pad(index + 1) + "  ·  " + cue.visitor.name;
    $("settlement-verdict").textContent = "你的指令  ·  " + (cue.allow ? "放行" : "赶走");
    $("settlement-stamp").textContent = final.stamp;
    $("settlement-file").hidden = false;
    setBeat("finding", "复核结果", final.finding);
    playSound(outcome === "protected" ? "audit-pass" : "audit-stop", run);
    afterBeat(run, 1650, () => showImpact(run));
  }

  function showImpact(run) {
    const { outcome } = run.result;
    const scene = $("screen-settlement");
    scene.style.setProperty("--consequence-image", endingImage(outcome));
    $("settlement-fish-sign").hidden = outcome !== "defected";
    setBeat("impact", "", endings[outcome].impact);
    playSound("impact-" + outcome, run);
    afterBeat(run, 1600, () => finishSettlement(true));
  }

  function startSettlement() {
    if (activeSettlement || state.decisions.length !== shifts[state.shift].length) return;
    cueScore(null);
    stopAmbient();
    const result = countResults();
    if (reducedMotion?.matches) {
      showEnding(result);
      return;
    }
    const run = { result, trigger: triggerIndex(result.outcome), timer: null, notes: new Set() };
    activeSettlement = run;
    const scene = $("screen-settlement");
    delete scene.dataset.outcome;
    scene.style.removeProperty("--consequence-image");
    $("settlement-file").hidden = true;
    $("settlement-fish-sign").hidden = true;
    $("settlement-log").replaceChildren(...state.decisions.map((_, index) => {
      const row = element("li", "settlement-slot");
      row.append(element("span", "slot-number", pad(index + 1)),
        element("span", "slot-status", "—"));
      return row;
    }));
    setBeat("lock", "交班指令已收到", "窗口关闭");
    showScreen("settlement");
    $("skip-settlement").focus({ preventScroll: true });
    playSound("audit-lock", run);
    afterBeat(run, 360, () => playAudit(run, 0));
  }

  function finishSettlement(animated = false) {
    if (!activeSettlement) return;
    const { result } = activeSettlement;
    cancelSettlement();
    showEnding(result, animated);
  }

  function showEnding({ missed, mistaken, correct, outcome }, animated = false) {
    state.outcome = outcome;
    const final = endings[state.outcome];
    const endingScreen = $("screen-ending");
    endingScreen.dataset.ending = state.outcome;
    endingScreen.classList.toggle("ending-reveal", animated);
    $("ending-scene").style.setProperty("--ending-image", endingImage(outcome));
    const badge = $("ending-badge");
    badge.textContent = final.badge ?? "";
    badge.hidden = !final.badge;
    $("ending-title").textContent = final.title;
    const verified = state.decisions.filter(entry => entry.picks.includes(entry.visitor.deduction.correct)).length;
    const firstTry = state.decisions.filter(entry => entry.picks[0] === entry.visitor.deduction.correct).length;
    journal.best[state.shift] = Math.max(journal.best[state.shift] || 0, correct);
    $("shift-record").textContent = shiftLabel(state.shift) + "　核实 " + verified + " / 8　一次核准 " + firstTry + "　最佳判对 " + journal.best[state.shift] + " / 8";
    const nextNight = journal.shifts[1-state.shift];
    $("alternate-shift").textContent = nextNight && nextNight.phase !== "ending" ? "继续" + shiftLabel(1-state.shift) : "换一班";
    const trigger = triggerIndex();
    const person = state.decisions[trigger]?.visitor.name;
    if (state.outcome === "shamed") {
      $("ending-line").textContent = `你给 ${pad(trigger + 1)} 号${person}开了门。下班刷工牌：「感谢来访。」`;
    } else if (state.outcome === "defected") {
      $("ending-line").textContent = "你赶走的第三位好客人" + person + "只问了一句「隔壁排哪队？」身后的人全跟着转了弯。";
    } else {
      $("ending-line").textContent = correct === 8
        ? firstTry === 8 ? "八份凭据，一笔没改。主管看完，把你那支笔也锁进了保险柜。" : "八个人，八笔全对。主管大喜，亲手把明晚的班也排给了你。"
        : "漏放一栏是零。主管在这儿就合上了值班簿。后面那" + (mistaken === 1 ? "一张" : "两张") + "投诉单，留给早班吧。";
    }
    $("ending-stats").replaceChildren(...[
      ["判对", correct], ["漏放", missed], ["误赶", mistaken],
    ].map(([label, value]) => {
      const stat = element("div", "ending-stat");
      stat.append(element("strong", "", pad(value)), element("span", "", label));
      return stat;
    }));
    $("fish-sign").hidden = state.outcome !== "defected";
    $("replay-settlement").hidden = Boolean(reducedMotion?.matches);
    showScreen("ending");
    checkpoint();
    cueScore("coda-" + outcome);
    if (animated) playSound(state.outcome);
    $("ending-title").focus({preventScroll:true});
  }

  function triggerIndex(outcome = state.outcome) {
    if (outcome === "shamed") return state.decisions.findIndex(entry => entry.miss);
    if (outcome !== "defected") return -1;
    let mistaken = 0;
    return state.decisions.findIndex(entry => {
      if (entry.mistake) mistaken += 1;
      return mistaken === 3;
    });
  }

  function renderReview(index) {
    const entry = state.decisions[index];
    if (!entry) return;
    state.reviewIndex = index;
    for (const pick of $("review-list").querySelectorAll("[data-review]")) {
      pick.setAttribute("aria-pressed", String(Number(pick.dataset.review) === index));
    }

    const { visitor, allow, answers } = entry;
    const evidence = element("ol");
    for (const clue of visitor.evidence) evidence.append(element("li", "", clue));
    const body = [
      element("h3", "", visitor.name),
      fieldList([
        { label: "组织归档", value: visitor.cn ? "中国佬 / Chinaman" : "优质用户" },
        { label: "你的判定", value: (allow ? "放行" : "赶走") + " · " + decisionStatus(entry) },
        { label: "应当", value: visitor.cn ? "赶走" : "放行" },
        { label: "核对单", value: entry.picks.includes(visitor.deduction.correct)
          ? (entry.picks.length === 1 ? "一次核准" : "复查后核实") : answers.some(n => visitor.questions[n].reveal) ? "已取证，未核实" : "未取证" },
      ]),
      element("h3", "pane-title", "决定性证据"),
      evidence,
    ];
    if (index === triggerIndex()) {
      const statement = state.outcome === "shamed"
        ? "这次放行触发了漏放结局。"
        : "这是本班第三次误赶，触发了倒戈结局。";
      body.push(element("p", "ending-trigger", statement));
    }
    const {deduction} = visitor;
    const answerKey = element("div", "review-key");
    answerKey.append(element("h4", "", deduction.prompt));
    for (const n of entry.picks.filter(n => n !== deduction.correct)) {
      answerKey.append(element("p", "review-miss", "曾选　" + deduction.options[n]));
    }
    answerKey.append(element("strong", "", "核实　" + deduction.options[deduction.correct]), element("p", "", deduction.reason));
    body.push(answerKey);
    visitor.questions.forEach((question, n) => {
      const exchange = element("details", "review-question");
      const status = answers.includes(n) ? "已问" : question.source === "check" ? "凭据追问" : "未问";
      exchange.append(element("summary", "", status + "　" + question.question),
        element("p", "", question.answer));
      if (question.reveal) exchange.append(element("p", "", question.revealTitle + "　" + question.reveal));
      body.push(exchange);
    });
    const detail = $("review-detail");
    detail.replaceChildren(...body);
    detail.scrollTop = 0;
  }

  function showReview() {
    const list = $("review-list");
    list.replaceChildren(...state.decisions.map((entry, index) => {
      const button = element("button", "button review-pick");
      button.type = "button";
      button.dataset.review = String(index);
      const wrong = entry.miss || entry.mistake;
      button.append(element("span", "review-number", pad(index + 1)),
        element("span", "", entry.visitor.name),
        element("span", "review-mark" + (wrong ? " review-error" : ""), decisionStatus(entry)));
      return button;
    }));
    const trigger = triggerIndex();
    const firstWrong = state.decisions.findIndex(entry => entry.miss || entry.mistake);
    renderReview(trigger >= 0 ? trigger : Math.max(firstWrong, 0));
    openModal(review);
    list.querySelector('[aria-pressed="true"]')?.focus();
  }

  let audioContext; let masterGain; let effectsGain; let roomTone;
  const decodedScores = new Map();
  let currentCue = null;
  let musicLevel = .78;

  function readSoundPreference() {
    try { return window.localStorage.getItem("shoe-cellar-sound") !== "off"; }
    catch { return true; }
  }

  function activateAudio() {
    if (!state.sound || document.hidden) return false;
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return false;
    try {
      if (!audioContext) {
        audioContext = new Audio();
        masterGain = audioContext.createGain();
        masterGain.connect(audioContext.destination);
        effectsGain = audioContext.createGain();
        effectsGain.gain.value = .42;
        effectsGain.connect(masterGain);
      }
      if (audioContext.state !== "running") audioContext.resume().catch(() => {});
      return true;
    } catch {
      return false;
    }
  }

  function decodeScore(name) {
    if (!decodedScores.has(name)) {
      const binary = atob(window.SHOE_SCORE[name]);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      decodedScores.set(name, audioContext.decodeAudioData(bytes.buffer).catch(error => {
        decodedScores.delete(name);
        throw error;
      }));
    }
    return decodedScores.get(name);
  }

  function setMusicLevel(level) {
    musicLevel = level;
    if (currentCue?.source && currentCue.name === "night-shift") {
      currentCue.gain.gain.setTargetAtTime(level, audioContext.currentTime, .11);
    }
  }

  async function playCurrentScore() {
    const cue = currentCue;
    if (!cue || cue.loading || cue.started || !activateAudio()) return;
    cue.loading = true;
    try {
      const buffer = await decodeScore(cue.name);
      if (currentCue !== cue || !state.sound || document.hidden) return;
      const source = audioContext.createBufferSource();
      const gain = audioContext.createGain();
      const now = audioContext.currentTime;
      source.buffer = buffer;
      source.loop = cue.name === "night-shift";
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(source.loop ? musicLevel : .82, now + .12);
      source.connect(gain).connect(masterGain);
      source.onended = () => {
        source.disconnect();
        gain.disconnect();
        cue.source = null;
      };
      source.start(now);
      cue.source = source;
      cue.gain = gain;
      cue.started = true;
    } catch (error) {
      console.warn("配乐加载失败", cue.name, error);
    } finally {
      cue.loading = false;
    }
  }

  function cueScore(name) {
    if (currentCue?.source) {
      const now = audioContext.currentTime;
      const gain = currentCue.gain.gain;
      const fade = state.sound && audioContext.state === "running" ? .12 : 0;
      const level = gain.value;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(level, now);
      gain.linearRampToValueAtTime(0, now + fade);
      currentCue.source.stop(now + fade);
    }
    currentCue = name ? { name, loading: false, started: false, source: null, gain: null } : null;
    playCurrentScore();
  }

  function startAmbient() {
    if (roomTone || !activateAudio()) return;
    const length = 3 * audioContext.sampleRate;
    const sample = audioContext.createBuffer(1, length, audioContext.sampleRate);
    const samples = sample.getChannelData(0);
    for (let i = 0; i < length; i += 1) samples[i] = (Math.random() * 2 - 1) * .35;
    roomTone = audioContext.createBufferSource();
    roomTone.buffer = sample;
    roomTone.loop = true;
    const closet = audioContext.createBiquadFilter();
    closet.type = "lowpass";
    closet.frequency.value = 670;
    const level = audioContext.createGain();
    level.gain.value = .22;
    roomTone.connect(closet).connect(level).connect(effectsGain);
    roomTone.onended = event => {
      event.target.disconnect();
      closet.disconnect();
      level.disconnect();
    };
    roomTone.start();
  }

  function stopAmbient() {
    if (!roomTone) return;
    roomTone.stop();
    roomTone = null;
  }

  const motifs = {
    arrive: [[106, 0, .08, "triangle"], [72, .085, .095, "triangle"]],
    tab: [[300, 0, .045, "triangle"]],
    paper: [[204,0,.06,"triangle"],[322,.065,.06,"triangle"],[402,.11,.085,"sine"]],
    pin: [[560,0,.05,"sine"],[720,.037,.06,"sine"]],
    verify: [[103,0,.09,"square"],[349,.06,.13,"triangle"],[523,.155,.23,"sine"]],
    retry: [[223,0,.09,"triangle"],[182,.07,.12,"triangle"]],
    "audit-error": [[122,0,.08,"triangle"],[74,.076,.19,"square"]],
    allow: [[182, 0, .1, "triangle"], [272, .08, .2, "sine"]],
    deny: [[144, 0, .15, "square"], [79, .1, .14, "triangle"]],
    "audit-lock": [[91, 0, .20, "triangle"], [47, .065, .32, "sine"], [390, .18, .055, "square"]],
    "audit-mark": [[450, 0, .042, "triangle"], [121, .012, .048, "square"]],
    "audit-stop": [[57, 0, .46, "sine"], [139, .045, .37, "triangle"], [98, .58, .26, "sine"]],
    "audit-pass": [[57, 0, .46, "sine"], [146, .45, .25, "triangle"]],
    "impact-shamed": [[68, 0, .38, "square"], [43.65, .09, .72, "sine"], [208, .41, .27, "triangle"]],
    "impact-defected": [[44, 0, .32, "sine"], [326, .37, .09, "square"], [195.99, .50, .38, "triangle"], [293.66, .57, .47, "sine"]],
    "impact-protected": [[73, .04, .47, "triangle"], [61, .37, .31, "sine"], [523.25, .65, .32, "sine"]],
    protected: [[196, 0, .32, "sine"], [246.94, .16, .38, "sine"], [293.66, .35, .5, "sine"]],
    shamed: [[155.56, 0, .38, "triangle"], [103.83, .16, .48, "square"], [69.3, .38, .62, "triangle"]],
    defected: [[130.81, 0, .25, "triangle"], [174.61, .20, .30, "sine"], [233.08, .39, .42, "triangle"], [261.63, .58, .57, "sine"]],
  };

  function playSound(name, settlement) {
    if (restoring || !activateAudio()) return;
    for (const [frequency, delay, duration, wave] of motifs[name]) {
      const time = audioContext.currentTime + delay;
      const oscillator = audioContext.createOscillator();
      oscillator.type = wave;
      oscillator.frequency.value = frequency;
      const level = audioContext.createGain();
      level.gain.setValueAtTime(.001, time);
      level.gain.exponentialRampToValueAtTime(wave === "square" ? .085 : .19, time + .015);
      level.gain.exponentialRampToValueAtTime(.001, time + duration);
      oscillator.connect(level).connect(effectsGain);
      if (settlement) {
        settlement.notes.add(level);
        oscillator.onended = () => {
          if (settlement.notes.delete(level)) level.disconnect();
        };
      }
      oscillator.start(time);
      oscillator.stop(time + duration + .01);
    }
  }

  const soundControls = document.querySelectorAll("[data-sound-toggle]");

  function showSoundPreference() {
    for (const button of soundControls) {
      button.textContent = state.sound ? "声音开" : "声音关";
      button.setAttribute("aria-pressed", String(state.sound));
      button.title = state.sound ? "关闭配乐和音效" : "开启配乐和音效";
    }
  }

  function toggleSound() {
    state.sound = !state.sound;
    showSoundPreference();
    try { localStorage.setItem("shoe-cellar-sound", state.sound ? "on" : "off"); }
    catch { /* The current game still remembers the choice when storage is unavailable. */ }
    if (state.sound) {
      if (masterGain) masterGain.gain.value = 1;
      playCurrentScore();
      if (state.screen === "game") startAmbient();
      playSound("tab");
    } else {
      if (masterGain) masterGain.gain.value = 0;
      stopAmbient();
    }
  }

  if (assets.scene) document.documentElement.style.setProperty("--scene-image", 'url("' + assets.scene + '")');
  if (assets.fish) {
    $("fish-icon").src = assets.fish;
    $("settlement-fish-icon").src = assets.fish;
  }
  chooseNight(selectedNight);
  $("start-game").addEventListener("click", () => enterNight(selectedNight));
  $("shift-select").addEventListener("click", event => {
    const tab = event.target.closest("[data-night]");
    if (tab) chooseNight(Number(tab.dataset.night));
  });
  $("leave-shift").addEventListener("click", toTitle);
  $("back-title").addEventListener("click", toTitle);
  $("open-slip").addEventListener("click", openSlip);
  $("reply-slip").addEventListener("click", () => {
    closeModal(evidenceReply);
    openSlip();
  });
  $("unpin").addEventListener("click", () => pinToken(""));
  document.addEventListener("click", event => {
    const tag = event.target.closest("[data-token]");
    if (!tag) return;
    pinToken(tag.dataset.token);
    for (const copy of evidenceReply.querySelectorAll("[data-token]")) {
      copy.setAttribute("aria-pressed", String(copy.dataset.token === state.pin));
    }
  });
  $("case-panel").addEventListener("click", event => {
    const pick = event.target.closest("[data-pick]");
    if (pick) tryPick(Number(pick.dataset.pick));
    if (event.target.closest('[data-action="follow"]')) {
      askQuestion(currentVisitor().questions.length - 1, matchMedia("(max-width:880px)").matches);
      refreshSlip();
    }
    if (event.target.closest('[data-action="request"]') && state.phase === "intake") {
      const index = leadIndex();
      const {source} = currentVisitor().questions[index];
      state.seenSources.add(source);
      askQuestion(index, matchMedia("(max-width:880px)").matches);
    }
  });
  $("speech-log").addEventListener("toggle", checkpoint, true);
  window.addEventListener("pagehide", checkpoint);
  $("rules-button").addEventListener("click", () => {
    $("continue-game").textContent = "回到窗口";
    openModal(rules);
  });
  $("continue-game").addEventListener("click", () => {
    closeModal(rules);
    if ($("continue-game").textContent === "开始值班") focusWindow();
    else $("rules-button").focus({ preventScroll: true });
  });
  $("close-rules").addEventListener("click", () => closeModal(rules, $("rules-button")));
  showSoundPreference();
  for (const button of soundControls) button.addEventListener("click", toggleSound);
  $("case-tabs").addEventListener("click", event => {
    const tab = event.target.closest("[data-tab]");
    if (tab) {
      setTab(tab.dataset.tab);
      playSound("tab");
    }
  });
  $("case-tabs").addEventListener("keydown", event => {
    const tab = event.target.closest("[data-tab]");
    if (!tab) return;
    const current = tabs.indexOf(tab);
    const offset = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!offset && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    const index = offset ? (current + offset + tabs.length) % tabs.length : event.key === "Home" ? 0 : tabs.length - 1;
    setTab(tabs[index].dataset.tab, true);
  });
  $("inspect-visitor").addEventListener("click", () => {
    setInspection(!state.inspected);
    checkpoint();
    playSound("tab");
  });
  $("question-list").addEventListener("click", event => {
    const choice = event.target.closest("[data-question]");
    if (choice) askQuestion(Number(choice.dataset.question));
  });
  $("ask-at-window").addEventListener("click", () => {
    askQuestion(Number($("ask-at-window").dataset.index), true);
  });
  const evidenceReply = $("evidence-reply");
  $("close-evidence-reply").addEventListener("click", () => closeModal(evidenceReply));
  evidenceReply.addEventListener("close", () => {
    const clue = evidenceReply.querySelector("details");
    const original = $(evidenceReply.dataset.exchange)?.querySelector("details");
    if (original && clue) original.open = clue.open;
    checkpoint();
    if (state.activeTab === "check") {
      const follow = panels.get("check").querySelector('[data-action="follow"]');
      if (!document.activeElement?.getClientRects().length || document.activeElement === document.body) {
        (follow?.getClientRects().length ? follow : $("tab-check")).focus({preventScroll:true});
      }
      return;
    }
    const trigger = $("ask-at-window");
    (trigger.getClientRects().length ? trigger : $("case-panel")).focus({ preventScroll: true });
  });
  $("speech-history").addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;
    const current = $("speech-log").querySelector(":scope > :not([hidden])");
    const previous = button.id === "previous-line";
    const target = previous ? current.previousElementSibling : current.nextElementSibling;
    if (!target) return;
    showSpeechPage(target);
    if (button.disabled) $(previous ? "following-line" : "previous-line").focus({ preventScroll: true });
  });
  $("return-to-evidence").addEventListener("click", () => {
    $("case-tabs").scrollIntoView({ block: "start" });
    $("case-panel").focus({ preventScroll: true });
  });
  $("allow-visitor").addEventListener("click", () => decide(true));
  $("deny-visitor").addEventListener("click", () => decide(false));
  $("next-visitor").addEventListener("click", nextVisitor);
  $("skip-settlement").addEventListener("click", () => finishSettlement());
  $("replay-settlement").addEventListener("click", startSettlement);
  $("review-button").addEventListener("click", showReview);
  $("close-review").addEventListener("click", () => closeModal(review, $("review-button")));
  $("review-list").addEventListener("click", event => {
    const button = event.target.closest("[data-review]");
    if (button) renderReview(Number(button.dataset.review));
  });
  $("replay-shift").addEventListener("click", () => startShift(state.shift));
  $("alternate-shift").addEventListener("click", () => {
    const night = 1 - state.shift;
    const other = journal.shifts[night];
    if (other && other.phase !== "ending") enterNight(night);
    else startShift(night);
  });
  document.addEventListener("keydown", event => {
    if (document.querySelector("dialog[open]")) return;
    if (event.defaultPrevented || event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return;
    if (event.key === "Escape" && state.screen === "game" && state.inspected) {
      setInspection(false);
      checkpoint();
      return;
    }
    if (event.key === "Escape" && state.screen === "settlement") {
      event.preventDefault();
      finishSettlement();
    }
    if (event.key === "1" || event.key === "2") decide(event.key === "1");
  });
  reducedMotion?.addEventListener?.("change", () => {
    if (reducedMotion.matches) finishSettlement();
    $("replay-settlement").hidden = reducedMotion.matches;
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      checkpoint();
      if (audioContext) audioContext.suspend().catch(() => {});
    } else if (state.sound && (currentCue || audioContext)) {
      activateAudio();
      playCurrentScore();
      if (state.screen === "game") startAmbient();
    }
  });

  window.ShoeCellar = Object.freeze({
    resolveOutcome,
    shifts: shifts.map(shift => shift.map(visitor => visitor.id)),
    currentState: () => ({
      screen: state.screen,
      shift: state.shift,
      position: state.position,
      activeTab: state.activeTab,
      phase: state.phase,
      outcome: state.outcome,
      picks: [...state.picks], pin: state.pin,
      decisions: state.decisions.map(({ visitor, allow, miss, mistake, answers, picks }) =>
        ({ id: visitor.id, allow, miss, mistake, answers: [...answers], picks: [...picks] })),
    }),
  });
})();
