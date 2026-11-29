(() => {
  "use strict";

  const assets = window.SHOE_ART;
  const visitorsById = new Map(window.SHOE_CASES.map(visitor => [visitor.id, visitor]));
  const shifts = [
    [
      ["21:02", "two-stops"],
      ["21:05", "lifted-edge"],
      ["21:08", "last-parcel"],
      ["21:11", "exhibit-caption"],
      ["21:14", "two-clocks"],
      ["21:17", "sales-floor"],
      ["21:20", "shared-antenna"],
      ["21:24", "hotel-in-ten"],
    ],
    [
      ["21:02", "lifted-edge"],
      ["21:05", "two-stops"],
      ["21:11", "exhibit-caption"],
      ["21:20", "misprinted-tag"],
      ["21:31", "shared-antenna"],
      ["21:33", "two-clocks"],
      ["21:35", "which-end"],
      ["21:38", "weather-contact"],
    ],
  ].map(shift => shift.map(([arrival, id]) => ({ ...visitorsById.get(id), arrival })));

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
    seenSources: new Set(),
    inspected: false,
    sound: readSoundPreference(),
    reviewIndex: 0,
    outcome: null,
  };
  let activeSettlement = null;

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
    state.answers.clear();
    state.seenSources.clear();
    state.inspected = false;

    $("game-case-counter").textContent = "访客 " + pad(index + 1) + " / " + pad(total);
    $("progress-marks").replaceChildren(...Array.from({ length: total }, (_, mark) =>
      element("i", mark === index ? "active" : mark < index ? "done" : "")));
    $("terminal-file").textContent = "档案 " + pad(visitor.portrait);
    $("visitor-name").textContent = visitor.name;
    $("visitor-arrival").textContent = visitor.arrival;
    $("speech-log").replaceChildren(element("p", "opening-line", visitor.intro));
    $("question-list").replaceChildren();
    state.seenSources.add("intro");
    $("speech-history").hidden = true;
    $("speech-log").scrollTop = 0;
    $("return-to-evidence").hidden = true;
    $("inspection-detail").textContent = visitor.detail;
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
    setTab("appearance");
  }

  function startShift(shiftIndex, first = false) {
    cancelSettlement();
    stopAmbient();
    state.shift = shiftIndex;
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

  function renderEvidence() {
    const visitor = currentVisitor();
    const panel = $("case-panel");
    const view = document.createDocumentFragment();
    const tab = state.activeTab;
    if (tab === "appearance") {
      view.append(element("h3", "pane-title", visitor.name + " · " + visitor.role),
        ...visitor.appearance.split("\n\n").map(paragraph => element("p", "clue-copy", paragraph)));
    } else if (tab === "resume") {
      for (const [kind, title] of [["work", "工作经历"], ["education", "教育经历"]]) {
        const entries = visitor.resume.filter(entry => entry.kind === kind);
        if (!entries.length) continue;
        const section = element("section", "resume-group");
        const heading = element("h3", "pane-title", title);
        heading.id = "resume-" + kind + "-heading";
        section.setAttribute("aria-labelledby", heading.id);
        section.append(heading, careerHistory(entries));
        view.append(section);
      }
    } else if (tab === "logins") {
      const materials = element("section", "verification-records");
      materials.append(element("h4", "record-subtitle", "当班核验材料"), fieldList(visitor.verification));
      view.append(element("h3", "pane-title", "近期登录 IP"), loginTable(visitor.logins), materials);
    } else {
      view.append(element("h3", "pane-title", "向 Claude 提出的问题"), promptHistory(visitor.prompts));
    }
    panel.replaceChildren(view);
    panel.setAttribute("aria-labelledby", "tab-" + tab);
    panel.scrollTop = 0;
  }

  function dialogueChoices() {
    const list = $("question-list");
    const questions = currentVisitor().questions;
    for (const [index, question] of questions.entries()) {
      if (!state.seenSources.has(question.source)) continue;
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
    $("question-dock").hidden = state.phase !== "intake" || !list.childElementCount;
    const ask = $("ask-at-window");
    const index = questions.findIndex(question => question.source === state.activeTab);
    ask.hidden = index < 0 || state.phase !== "intake";
    if (!ask.hidden) {
      const asked = state.answers.has(index);
      ask.dataset.index = String(index);
      ask.textContent = asked ? "回看回答" : "追问";
      ask.setAttribute("aria-label", (asked ? "回看问答，" : "追问，") + questions[index].question);
    }
  }

  function setTab(tab, focus = false) {
    state.activeTab = tab;
    state.seenSources.add(tab);
    for (const button of tabs) {
      const selected = button.dataset.tab === tab;
      const hasQuestion = currentVisitor().questions.some(question => question.source === button.dataset.tab);
      button.classList.toggle("has-question", hasQuestion && state.phase === "intake");
      button.setAttribute("aria-selected", String(selected));
      button.tabIndex = selected ? 0 : -1;
      if (selected && focus) button.focus();
    }
    renderEvidence();
    dialogueChoices();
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
  }

  function askQuestion(index, fromMaterials = false) {
    const visitor = currentVisitor();
    const question = visitor.questions[index];
    if (state.phase !== "intake" || !question || !state.seenSources.has(question.source)) return;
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
      log.append(exchange);
    }
    showSpeechPage(exchange);
    if (fromMaterials) {
      const reply = exchange.cloneNode(true);
      reply.removeAttribute("id");
      const reader = $("evidence-reply");
      reader.dataset.exchange = id;
      $("evidence-reply-body").replaceChildren(reply);
      openModal(reader);
      $("evidence-reply-body").scrollTop = 0;
    } else {
      $("return-to-evidence").hidden = false;
    }
    playSound("tab");
  }

  function decide(allow) {
    if (state.screen !== "game" || state.phase !== "intake" || rules.hasAttribute("open")) return;
    const visitor = currentVisitor();
    state.decisions.push({
      visitor,
      allow,
      miss: allow && visitor.cn,
      mistake: !allow && !visitor.cn,
      answers: [...state.answers],
    });
    state.phase = "decided";
    const log = $("speech-log");
    const farewell = spokenLine("reaction-line", visitor.name, allow ? visitor.reaction.allow : visitor.reaction.deny);
    log.append(farewell);
    showSpeechPage(farewell);
    for (const tab of tabs) tab.classList.remove("has-question");
    setInspection(false);
    $("inspect-visitor").disabled = true;
    $("return-to-evidence").hidden = true;
    $("visitor-window").classList.add("departing");
    $("gate-feedback").textContent = allow ? "门禁开启。欢迎，亲爱的用户。" : "门禁关闭。请访客离开窗口。";
    $("allow-visitor").disabled = true;
    $("deny-visitor").disabled = true;
    $("decision-actions").hidden = true;
    $("next-actions").hidden = false;
    const last = state.position === shifts[state.shift].length - 1;
    const next = $("next-visitor");
    next.firstChild.nodeValue = last ? "结束值班 " : "下一位 ";
    playSound(allow ? "allow" : "deny");
    next.focus();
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
    if (index === 0) setBeat("audit", "门禁指令存档", "逐笔复核");

    const entry = state.decisions[index];
    const row = log.children[index];
    row.dataset.status = entry.miss || entry.mistake ? "error" : "ok";
    row.lastElementChild.textContent = decisionStatus(entry);
    if (index > 0) log.children[index - 1].classList.remove("current");
    row.classList.add("current");
    playSound("audit-mark", run);

    const next = index + 1;
    if (next < state.decisions.length) afterBeat(run, 140, () => playAudit(run, next));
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
    afterBeat(run, 1310, () => showImpact(run));
  }

  function showImpact(run) {
    const { outcome } = run.result;
    const scene = $("screen-settlement");
    scene.style.setProperty("--consequence-image", endingImage(outcome));
    $("settlement-fish-sign").hidden = outcome !== "defected";
    setBeat("impact", "", endings[outcome].impact);
    playSound("impact-" + outcome, run);
    afterBeat(run, 1160, () => finishSettlement(true));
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
    const trigger = triggerIndex();
    const person = state.decisions[trigger]?.visitor.name;
    if (state.outcome === "shamed") {
      $("ending-line").textContent = `你给 ${pad(trigger + 1)} 号${person}开了门。下班刷工牌：「感谢来访。」`;
    } else if (state.outcome === "defected") {
      $("ending-line").textContent = person + " 是第三位被误赶的访客。对面的招牌亮了，窗口前的队伍也跟了过去。";
    } else {
      $("ending-line").textContent = "闸门升起。鞋窖组织保住了门禁席，来接班的人向你点了点头。";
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
    cueScore("coda-" + outcome);
    if (animated) playSound(state.outcome);
    $("ending-title").focus();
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
        { label: "追问", value: answers.length ? answers.map(n => visitor.questions[n].question).join(" / ") : "本案没有追问" },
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
    if (!activateAudio()) return;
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
  $("start-game").addEventListener("click", () => startShift(0, true));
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
    const trigger = $("ask-at-window");
    (trigger.getClientRects().length ? trigger : $("speech-log")).focus({ preventScroll: true });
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
  $("alternate-shift").addEventListener("click", () => startShift(1 - state.shift));
  document.addEventListener("keydown", event => {
    if (evidenceReply.open) return;
    if (event.defaultPrevented || event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return;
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
      decisions: state.decisions.map(({ visitor, allow, miss, mistake, answers }) =>
        ({ id: visitor.id, allow, miss, mistake, answers: [...answers] })),
    }),
  });
})();
