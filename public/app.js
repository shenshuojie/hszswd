const STORAGE_KEY = "red-quiz-progress-v3";
let total = 0;
const CATEGORY_LABELS = {
  knowledge: "知识问答",
};

const elements = {
  pageShell: document.querySelector(".page-shell"),
  navButtons: [...document.querySelectorAll(".nav-button")],
  practiceView: document.querySelector("#practiceView"),
  libraryView: document.querySelector("#libraryView"),
  appendixView: document.querySelector("#appendixView"),
  topTotal: document.querySelector("#topTotal"),
  modeButtons: [...document.querySelectorAll(".mode-button")],
  resetButton: document.querySelector("#resetButton"),
  resetDialog: document.querySelector("#resetDialog"),
  confirmResetButton: document.querySelector("#confirmResetButton"),
  scopeSelect: document.querySelector("#scopeSelect"),
  answeredCount: document.querySelector("#answeredCount"),
  progressRing: document.querySelector("#progressRing"),
  progressPercent: document.querySelector("#progressPercent"),
  correctCount: document.querySelector("#correctCount"),
  wrongCount: document.querySelector("#wrongCount"),
  questionMap: document.querySelector("#questionMap"),
  mapStatus: document.querySelector("#mapStatus"),
  reviewButton: document.querySelector("#reviewButton"),
  reviewCount: document.querySelector("#reviewCount"),
  quizView: document.querySelector("#quizView"),
  completionView: document.querySelector("#completionView"),
  emptyView: document.querySelector("#emptyView"),
  questionIndex: document.querySelector("#questionIndex"),
  questionState: document.querySelector("#questionState"),
  questionCategory: document.querySelector("#questionCategory"),
  questionNumber: document.querySelector("#questionNumber"),
  questionText: document.querySelector("#questionText"),
  answerForm: document.querySelector("#answerForm"),
  answerInput: document.querySelector("#answerInput"),
  inputCount: document.querySelector("#inputCount"),
  submitButton: document.querySelector("#submitButton"),
  nextButton: document.querySelector("#nextButton"),
  skipButton: document.querySelector("#skipButton"),
  feedback: document.querySelector("#feedback"),
  feedbackIcon: document.querySelector("#feedbackIcon"),
  feedbackTitle: document.querySelector("#feedbackTitle"),
  feedbackMessage: document.querySelector("#feedbackMessage"),
  correctAnswer: document.querySelector("#correctAnswer"),
  completionKicker: document.querySelector("#completionKicker"),
  completionTitle: document.querySelector("#completionTitle"),
  completionSummary: document.querySelector("#completionSummary"),
  completionCorrect: document.querySelector("#completionCorrect"),
  completionRate: document.querySelector("#completionRate"),
  completionWrong: document.querySelector("#completionWrong"),
  restartRoundButton: document.querySelector("#restartRoundButton"),
  reviewWrongButton: document.querySelector("#reviewWrongButton"),
  openLibraryFromEmpty: document.querySelector("#openLibraryFromEmpty"),
  bankSearch: document.querySelector("#bankSearch"),
  bankFilters: [...document.querySelectorAll(".bank-filter")],
  bankCountAll: document.querySelector("#bankCountAll"),
  bankCountKnowledge: document.querySelector("#bankCountKnowledge"),
  appendixTotal: document.querySelector("#appendixTotal"),
  appendixContent: document.querySelector("#appendixContent"),
  libraryWrongCount: document.querySelector("#libraryWrongCount"),
  selectWrongButton: document.querySelector("#selectWrongButton"),
  startWrongTestButton: document.querySelector("#startWrongTestButton"),
  bankListTitle: document.querySelector("#bankListTitle"),
  bankListCount: document.querySelector("#bankListCount"),
  bankList: document.querySelector("#bankList"),
  selectVisibleButton: document.querySelector("#selectVisibleButton"),
  clearSelectionButton: document.querySelector("#clearSelectionButton"),
  selectedCount: document.querySelector("#selectedCount"),
  customName: document.querySelector("#customName"),
  selectionBreakdown: document.querySelector("#selectionBreakdown"),
  startCustomButton: document.querySelector("#startCustomButton"),
  practiceCustomButton: document.querySelector("#practiceCustomButton"),
  toast: document.querySelector("#toast"),
};

const saved = readSavedState();
const state = {
  questions: [],
  appendix: {},
  byId: new Map(),
  categoryCounts: {},
  progress: saved.progress || {},
  drafts: saved.drafts || {},
  mode: saved.mode || "sequence",
  activeMode: saved.mode || "sequence",
  scope: saved.scope || "all",
  currentId: saved.currentId || null,
  customIds: (saved.customIds || []).filter((id) => Number.isInteger(id)),
  customName: saved.customName || "我的自测题",
  selectedIds: new Set(
    (saved.selectedIds || []).filter((id) => Number.isInteger(id)),
  ),
  revealedIds: new Set(),
  sessionDone: new Set(),
  order: [],
  activeFilter: "all",
  search: "",
  view: "practice",
  submitting: false,
  toastTimer: null,
};

function readSavedState() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
  } catch {
    return {};
  }
}

function persist() {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      progress: state.progress,
      drafts: state.drafts,
      mode: state.mode,
      scope: state.scope,
      currentId: state.currentId,
      customIds: state.customIds,
      customName: state.customName,
      selectedIds: [...state.selectedIds],
    }),
  );
}

async function init() {
  try {
    const response = await fetch("questions.json");
    if (!response.ok) {
      throw new Error("题库加载失败");
    }
    const data = await response.json();
    state.questions = data.map((question) => {
      const category = question.category || "knowledge";
      const categoryLabel = CATEGORY_LABELS[category] || CATEGORY_LABELS.knowledge;
      return {
        ...question,
        category,
        category_label: categoryLabel,
        group: question.group || categoryLabel,
      };
    });
    total = state.questions.length;
    state.byId = new Map(state.questions.map((question) => [question.id, question]));
    state.categoryCounts = state.questions.reduce(
      (counts, question) => {
        counts[question.category] += 1;
        return counts;
      },
      { knowledge: 0 },
    );
    const appendixResponse = await fetch("appendix.json");
    if (!appendixResponse.ok) {
      throw new Error("附录加载失败");
    }
    state.appendix = await appendixResponse.json();
    elements.topTotal.textContent = String(total);
    document.querySelectorAll(".progress-heading small").forEach((element) => {
      element.textContent = `/${total}`;
    });
    document.querySelectorAll(".library-header strong").forEach((element) => {
      if (/^\d+$/.test(element.textContent.trim())) {
        element.textContent = String(total);
      }
    });
    cleanseSavedIds();
    buildInitialState();
    renderAll();
  } catch (error) {
    elements.questionText.textContent = "题库加载失败，请刷新页面重试。";
    showToast(error.message || "题库加载失败");
  }
}

const PARENTHETICAL_RE = /[（(][^）)]*[）)]/g;
const LIST_RE = /[、,，;；和与及]/;
const SLASH_RE = /[/／]/;

function normalizeAnswer(value) {
  let text = String(value || "").normalize("NFKC").toLowerCase();
  text = text.replace(/[\s\u3000\p{P}\p{S}]+/gu, "");
  text = text.replace(/^(?:我的答案是|答案是|答案|答)/, "");
  text = text.replace(/〇/g, "零");
  return text.replace(/(\d)年$/, "$1");
}

function candidateAnswers(question) {
  const core = question.answer.replace(PARENTHETICAL_RE, "");
  return [
    question.answer,
    core,
    ...core.split(SLASH_RE),
    ...(question.aliases || []),
  ].filter((value, index, values) => value.trim() && values.indexOf(value) === index);
}

function sequenceRatio(first, second) {
  if (!first || !second) {
    return 0;
  }
  const previous = new Array(second.length + 1).fill(0);
  let longest = 0;
  for (let firstIndex = 1; firstIndex <= first.length; firstIndex += 1) {
    let diagonal = 0;
    for (let secondIndex = 1; secondIndex <= second.length; secondIndex += 1) {
      const oldValue = previous[secondIndex];
      if (first[firstIndex - 1] === second[secondIndex - 1]) {
        previous[secondIndex] = diagonal + 1;
        longest = Math.max(longest, previous[secondIndex]);
      } else {
        previous[secondIndex] = 0;
      }
      diagonal = oldValue;
    }
  }
  return (2 * longest) / (first.length + second.length);
}

function matchesCandidate(userAnswer, candidate) {
  const normalizedUser = normalizeAnswer(userAnswer);
  const normalizedCandidate = normalizeAnswer(candidate);
  if (!normalizedUser || !normalizedCandidate) {
    return false;
  }
  if (normalizedUser === normalizedCandidate) {
    return true;
  }
  if (
    normalizedCandidate.length >= 2 &&
    normalizedUser.includes(normalizedCandidate)
  ) {
    return true;
  }
  if (
    normalizedUser.length >= 4 &&
    normalizedCandidate.includes(normalizedUser) &&
    normalizedUser.length / normalizedCandidate.length >= 0.72
  ) {
    return true;
  }

  const parts = candidate
    .replace(PARENTHETICAL_RE, "")
    .split(LIST_RE)
    .map(normalizeAnswer)
    .filter(Boolean);
  if (parts.length >= 2 && parts.every((part) => normalizedUser.includes(part))) {
    return true;
  }

  return (
    normalizedCandidate.length >= 8 &&
    sequenceRatio(normalizedUser, normalizedCandidate) >= 0.92
  );
}

function checkAnswer(question, userAnswer) {
  return candidateAnswers(question).some((candidate) =>
    matchesCandidate(userAnswer, candidate),
  );
}

function cleanseSavedIds() {
  state.customIds = state.customIds.filter((id) => state.byId.has(id));
  state.selectedIds = new Set(
    [...state.selectedIds].filter((id) => state.byId.has(id)),
  );
  Object.keys(state.progress).forEach((id) => {
    if (!state.byId.has(Number(id))) {
      delete state.progress[id];
    }
  });
}

function buildInitialState() {
  elements.topTotal.textContent = String(state.questions.length);
  elements.customName.value = state.customName;
  if (state.scope === "custom" && !state.customIds.length) {
    state.scope = "all";
  }
  state.activeMode = state.mode;
  updateModeButtons();
  buildOrder();
  if (!state.currentId || !state.byId.has(state.currentId)) {
    state.currentId = firstUnansweredId();
  }
}

function buildOrder() {
  let ids;
  if (state.activeMode === "review") {
    ids = wrongIds();
  } else if (state.activeMode === "custom") {
    ids = state.customIds.filter((id) => state.byId.has(id));
  } else {
    ids = scopeIds(state.scope);
  }
  if (state.mode === "random" && state.activeMode !== "review") {
    shuffle(ids);
  }
  state.order = ids;
}

function scopeIds(scope) {
  if (scope === "custom") {
    return state.customIds.filter((id) => state.byId.has(id));
  }
  return state.questions
    .filter((question) => scope === "all" || question.category === scope)
    .map((question) => question.id);
}

function shuffle(values) {
  for (let index = values.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [values[index], values[swapIndex]] = [values[swapIndex], values[index]];
  }
}

function updateModeButtons() {
  elements.modeButtons.forEach((button) => {
    button.classList.toggle("is-active", button.dataset.mode === state.mode);
  });
}

function firstUnansweredId() {
  return state.order.find((id) => !state.progress[id]) ?? state.order[0] ?? null;
}

function getCounts() {
  const entries = Object.values(state.progress);
  return {
    answered: entries.length,
    correct: entries.filter((item) => item.result === "correct").length,
    wrong: entries.filter((item) => item.result === "wrong").length,
  };
}

function wrongIds() {
  return state.questions
    .filter((question) => state.progress[question.id]?.result === "wrong")
    .map((question) => question.id);
}

function renderAll() {
  renderPractice();
  renderLibrary();
  renderAppendix();
  setView(state.view);
}

function renderPractice() {
  updateOverview();
  if (!state.order.length) {
    showEmpty();
    return;
  }
  if (!state.currentId) {
    showCompletion();
    return;
  }
  if (!state.order.includes(state.currentId)) {
    state.currentId = firstUnansweredId();
  }
  if (!state.currentId) {
    showCompletion();
    return;
  }
  showQuiz();
  renderQuestion();
}

function updateOverview() {
  const counts = getCounts();
  const percent = total ? Math.round((counts.answered / total) * 100) : 0;

  elements.answeredCount.textContent = String(counts.answered);
  elements.correctCount.textContent = String(counts.correct);
  elements.wrongCount.textContent = String(counts.wrong);
  elements.progressPercent.textContent = `${percent}%`;
  elements.progressRing.style.setProperty("--progress", `${percent * 3.6}deg`);
  elements.reviewCount.textContent = String(counts.wrong);
  elements.reviewButton.disabled = counts.wrong === 0;
  elements.scopeSelect.value = state.scope;
  const customOption = elements.scopeSelect.querySelector('option[value="custom"]');
  customOption.disabled = state.customIds.length === 0;
  elements.mapStatus.textContent =
    state.activeMode === "review"
      ? "错题复习"
      : `${scopeLabel(state.scope)} · ${state.order.length} 道`;
  renderQuestionMap();
}

function scopeLabel(scope) {
  const labels = {
    all: "全部题库",
    knowledge: "知识问答",
    custom: state.customName || "我的自选题",
  };
  return labels[scope] || "练习";
}

function renderQuestionMap() {
  const fragment = document.createDocumentFragment();
  const ids = state.order;
  ids.forEach((id) => {
    const question = state.byId.get(id);
    const record = state.progress[id];
    const button = document.createElement("button");
    button.type = "button";
    button.className = `map-dot category-${question.category}`;
    button.textContent = String(id);
    button.setAttribute("aria-label", `第 ${id} 题`);
    button.title = `第 ${id} 题：${
      record ? (record.result === "correct" ? "已答对" : "待加强") : "未作答"
    }`;
    button.classList.toggle("is-current", id === state.currentId);
    if (record) {
      button.classList.add(record.result === "correct" ? "is-correct" : "is-wrong");
    }
    button.addEventListener("click", () => openQuestion(id));
    fragment.append(button);
  });
  elements.questionMap.replaceChildren(fragment);
}

function showQuiz() {
  elements.quizView.hidden = false;
  elements.completionView.hidden = true;
  elements.emptyView.hidden = true;
}

function showEmpty() {
  elements.quizView.hidden = true;
  elements.completionView.hidden = true;
  elements.emptyView.hidden = false;
}

function showCompletion() {
  const stats = completionStats();
  const isReview = state.activeMode === "review";
  const isCustom = state.activeMode === "custom";
  const rate = stats.answered ? Math.round((stats.correct / stats.answered) * 100) : 0;

  elements.quizView.hidden = true;
  elements.emptyView.hidden = true;
  elements.completionView.hidden = false;
  elements.completionKicker.textContent = isReview ? "错题复习完成" : isCustom ? "自选题库完成" : "练习完成";
  elements.completionTitle.textContent = isReview
    ? "错题已经重新核对"
    : isCustom
      ? `${state.customName || "我的自测题"}已完成`
      : `${scopeLabel(state.scope)}练习完成`;
  elements.completionSummary.textContent = isReview
    ? stats.wrong
      ? "还有需要继续巩固的题目，可以再次进入错题复习。"
      : "所有错题均已答对，练习记录已更新。"
    : "练习记录已保存在当前浏览器中，可以随时继续。";
  elements.completionCorrect.textContent = String(stats.correct);
  elements.completionRate.textContent = `${rate}%`;
  elements.completionWrong.textContent = String(stats.wrong);
  elements.restartRoundButton.textContent = isReview ? "再复习一轮" : "再练一次";
  elements.reviewWrongButton.disabled = getCounts().wrong === 0;
}

function completionStats() {
  let ids;
  if (state.activeMode === "custom") {
    ids = state.customIds;
  } else if (state.activeMode === "review") {
    ids = [...state.sessionDone];
  } else {
    ids = scopeIds(state.scope);
  }
  const records = ids.map((id) => state.progress[id]).filter(Boolean);
  return {
    answered: records.length,
    correct: records.filter((record) => record.result === "correct").length,
    wrong: state.activeMode === "review" ? getCounts().wrong : records.filter((record) => record.result === "wrong").length,
  };
}

function renderQuestion() {
  const question = state.byId.get(state.currentId);
  if (!question) {
    showCompletion();
    return;
  }

  elements.quizView.hidden = false;
  elements.completionView.hidden = true;
  elements.emptyView.hidden = true;
  elements.questionIndex.textContent = String(question.id).padStart(2, "0");
  elements.questionNumber.textContent = String(question.id);
  elements.questionCategory.textContent = question.category_label;
  elements.questionCategory.dataset.category = question.category;
  elements.questionText.textContent = question.question;
  elements.answerInput.value = state.drafts[question.id] || "";
  updateInputCount();
  elements.feedback.hidden = true;
  elements.nextButton.hidden = true;
  elements.submitButton.hidden = false;
  elements.submitButton.disabled = false;
  elements.answerForm.hidden = false;
  elements.answerInput.disabled = false;
  elements.skipButton.hidden = false;

  const isFreshSession =
    (state.activeMode === "review" || state.activeMode === "custom") &&
    !state.sessionDone.has(question.id);
  const record = isFreshSession ? null : state.progress[question.id];
  elements.questionState.textContent = record
    ? record.result === "correct"
      ? "已答对"
      : "待加强"
    : "待完成";

  if (record) {
    showStoredResult(record, question);
  } else {
    window.setTimeout(() => elements.answerInput.focus(), 40);
  }
  persist();
}

function showStoredResult(record, question) {
  renderFeedback({
    correct: record.result === "correct",
    expected: question.answer || record.expected,
  });
  elements.answerInput.disabled = true;
  elements.answerInput.value = record.answer || "";
  updateInputCount();
  elements.skipButton.hidden = true;
  elements.submitButton.hidden = true;
}

function renderFeedback(result) {
  elements.feedback.hidden = false;
  elements.feedback.classList.toggle("is-wrong", !result.correct);
  elements.feedbackIcon.textContent = result.correct ? "✓" : "!";
  elements.feedbackTitle.textContent = result.correct ? "回答正确" : "答案暂未匹配";
  elements.feedbackMessage.textContent = result.correct
    ? "核对完成，继续下一题。"
    : "对照标准答案，再巩固一次。";
  elements.correctAnswer.textContent = result.expected;
  elements.nextButton.hidden = false;
  elements.submitButton.hidden = true;
  elements.skipButton.hidden = true;
  elements.answerInput.disabled = true;
}

async function submitAnswer(event) {
  event.preventDefault();
  if (state.submitting || !state.currentId) {
    return;
  }

  const answer = elements.answerInput.value.trim();
  if (!answer) {
    showToast("请先输入答案");
    elements.answerInput.focus();
    return;
  }

  state.submitting = true;
  elements.submitButton.disabled = true;
  try {
    const question = state.byId.get(state.currentId);
    const result = {
      correct: checkAnswer(question, answer),
      expected: question.answer,
    };

    state.progress[state.currentId] = {
      result: result.correct ? "correct" : "wrong",
      answer,
      expected: result.expected,
    };
    state.drafts[state.currentId] = answer;
    state.sessionDone.add(state.currentId);
    persist();
    renderFeedback(result);
    updateOverview();
    renderLibrarySummary();
  } catch (error) {
    showToast(error.message || "核对失败，请重试");
  } finally {
    state.submitting = false;
    elements.submitButton.disabled = false;
  }
}

function showAnswer() {
  if (!state.currentId) {
    return;
  }
  const question = state.byId.get(state.currentId);
  const answer = elements.answerInput.value.trim();
  state.progress[state.currentId] = {
    result: "wrong",
    answer,
    expected: question.answer,
  };
  state.sessionDone.add(state.currentId);
  persist();
  renderFeedback({ correct: false, expected: question.answer });
  updateOverview();
  renderLibrarySummary();
}

function nextQuestion() {
  const currentIndex = state.order.indexOf(state.currentId);
  if (state.activeMode === "custom") {
    const nextId = state.order[currentIndex + 1];
    if (nextId) {
      openQuestion(nextId);
    } else {
      state.currentId = null;
      persist();
      renderPractice();
    }
    return;
  }

  const remaining = state.order.slice(currentIndex + 1);
  const nextId = remaining.find((id) => {
    const record = state.progress[id];
    if (state.activeMode === "review") {
      return record?.result === "wrong";
    }
    return !record;
  });

  if (nextId) {
    openQuestion(nextId);
    return;
  }

  state.currentId = null;
  persist();
  renderPractice();
}

function openQuestion(id) {
  if (!state.byId.has(id)) {
    return;
  }
  state.currentId = id;
  persist();
  renderPractice();
}

function startReview() {
  const ids = wrongIds();
  if (!ids.length) {
    showToast("当前没有错题");
    return;
  }
  state.activeMode = "review";
  state.sessionDone = new Set();
  state.order = ids;
  state.currentId = ids[0];
  setView("practice");
  persist();
  renderPractice();
}

function changeMode(mode) {
  if (mode === state.mode && state.activeMode !== "review") {
    return;
  }
  state.mode = mode;
  state.activeMode = mode;
  buildOrder();
  state.currentId = firstUnansweredId();
  updateModeButtons();
  persist();
  renderPractice();
}

function changeScope(scope) {
  if (scope === "custom" && !state.customIds.length) {
    showToast("请先在题库中选择题目");
    elements.scopeSelect.value = state.scope;
    return;
  }
  state.scope = scope;
  state.activeMode = state.mode;
  state.sessionDone = new Set();
  buildOrder();
  state.currentId = firstUnansweredId();
  persist();
  renderPractice();
}

function resetProgress() {
  state.progress = {};
  state.drafts = {};
  state.sessionDone = new Set();
  state.currentId = firstUnansweredId();
  persist();
  renderPractice();
  renderLibrarySummary();
  showToast("练习记录已清空");
}

function restartRound() {
  state.sessionDone = new Set();
  if (state.activeMode === "review") {
    const ids = wrongIds();
    state.order = ids;
    state.currentId = ids[0] || null;
  } else if (state.activeMode === "custom") {
    state.order = state.customIds.filter((id) => state.byId.has(id));
    state.currentId = state.order[0] || null;
  } else {
    const ids = scopeIds(state.scope);
    ids.forEach((id) => {
      delete state.progress[id];
      delete state.drafts[id];
    });
    state.activeMode = state.mode;
    buildOrder();
    state.currentId = firstUnansweredId();
  }
  persist();
  renderPractice();
  renderLibrarySummary();
  showToast("已开始新一轮练习");
}

function updateInputCount() {
  elements.inputCount.textContent = `${elements.answerInput.value.length} / 500`;
}

function setView(view) {
  state.view = view;
  elements.practiceView.hidden = view !== "practice";
  elements.libraryView.hidden = view !== "library";
  elements.appendixView.hidden = view !== "appendix";
  elements.pageShell.classList.toggle("is-library", view === "library");
  elements.pageShell.classList.toggle("is-appendix", view === "appendix");
  elements.navButtons.forEach((button) => {
    button.classList.toggle("is-active", button.dataset.view === view);
  });
}

function renderLibrary() {
  renderLibrarySummary();
  renderBankList();
}

function renderAppendix() {
  const groups = Object.entries(state.appendix);
  const totalWorks = groups.reduce((sum, [, items]) => sum + items.length, 0);
  elements.appendixTotal.textContent = String(totalWorks);

  if (!groups.length) {
    elements.appendixContent.replaceChildren();
    return;
  }

  const fragment = document.createDocumentFragment();
  groups.forEach(([groupName, items]) => {
    const section = document.createElement("section");
    section.className = "appendix-group";

    const header = document.createElement("div");
    header.className = "appendix-group-heading";
    const title = document.createElement("h3");
    title.textContent = groupName;
    const count = document.createElement("span");
    count.textContent = `${items.length} 部`;
    header.append(title, count);

    const list = document.createElement("div");
    list.className = "appendix-list";
    items.forEach((item, index) => {
      const article = document.createElement("article");
      article.className = "appendix-item";
      const number = document.createElement("span");
      number.className = "appendix-number";
      number.textContent = String(index + 1).padStart(2, "0");
      const body = document.createElement("div");
      const itemTitle = document.createElement("h4");
      itemTitle.textContent = item.title;
      const description = document.createElement("p");
      description.textContent = item.description || "原题库未提供简介。";
      body.append(itemTitle, description);
      article.append(number, body);
      list.append(article);
    });

    section.append(header, list);
    fragment.append(section);
  });
  elements.appendixContent.replaceChildren(fragment);
}

function renderLibrarySummary() {
  const counts = getCounts();
  elements.bankCountAll.textContent = String(state.questions.length);
  elements.bankCountKnowledge.textContent = String(
    state.categoryCounts.knowledge || 0,
  );
  elements.libraryWrongCount.textContent = String(counts.wrong);
  elements.selectWrongButton.disabled = counts.wrong === 0;
  elements.startWrongTestButton.disabled = counts.wrong === 0;
  elements.customName.value = state.customName;
  updateSelectionSummary();
}

function filteredQuestions() {
  const query = state.search.trim().toLowerCase();
  return state.questions.filter((question) => {
    const matchesFilter =
      state.activeFilter === "all" || question.category === state.activeFilter;
    if (!matchesFilter) {
      return false;
    }
    if (!query) {
      return true;
    }
    return `${question.id} ${question.question} ${question.answer} ${question.category_label} ${question.group}`
      .toLowerCase()
      .includes(query);
  });
}

function renderBankList() {
  const questions = filteredQuestions();
  const filterLabels = {
    all: "全部题目",
    knowledge: "知识问答",
  };
  elements.bankListTitle.textContent = filterLabels[state.activeFilter];
  elements.bankListCount.textContent = `${questions.length} 道`;
  elements.bankFilters.forEach((button) => {
    button.classList.toggle("is-active", button.dataset.filter === state.activeFilter);
  });

  if (!questions.length) {
    const empty = document.createElement("div");
    empty.className = "bank-list-empty";
    empty.textContent = "没有找到匹配的题目。";
    elements.bankList.replaceChildren(empty);
    return;
  }

  const fragment = document.createDocumentFragment();
  questions.forEach((question) => {
    const item = document.createElement("article");
    item.className = "bank-item";
    item.classList.toggle("is-selected", state.selectedIds.has(question.id));

    const checkWrap = document.createElement("label");
    checkWrap.className = "bank-check";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = state.selectedIds.has(question.id);
    checkbox.setAttribute("aria-label", `选择第 ${question.id} 题`);
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) {
        state.selectedIds.add(question.id);
      } else {
        state.selectedIds.delete(question.id);
      }
      item.classList.toggle("is-selected", checkbox.checked);
      persist();
      updateSelectionSummary();
    });
    checkWrap.append(checkbox);

    const body = document.createElement("div");
    body.className = "bank-item-body";
    const meta = document.createElement("div");
    meta.className = "bank-item-meta";
    const category = document.createElement("span");
    category.className = `category-tag category-${question.category}`;
    category.textContent = question.category_label;
    const group = document.createElement("span");
    const groupText =
      question.group === question.category_label ? "" : `${question.group} · `;
    group.textContent = `${groupText}#${String(question.id).padStart(3, "0")}`;
    meta.append(category, group);

    const questionText = document.createElement("p");
    questionText.className = "bank-question";
    questionText.textContent = question.question;

    const answer = document.createElement("div");
    answer.className = "bank-answer";
    answer.hidden = !state.revealedIds.has(question.id);
    answer.textContent = `正确答案：${question.answer}`;
    body.append(meta, questionText, answer);

    const reveal = document.createElement("button");
    reveal.type = "button";
    reveal.className = "answer-toggle";
    reveal.textContent = answer.hidden ? "查看答案" : "收起答案";
    reveal.addEventListener("click", () => {
      const isHidden = answer.hidden;
      answer.hidden = !isHidden;
      reveal.textContent = isHidden ? "收起答案" : "查看答案";
      if (isHidden) {
        state.revealedIds.add(question.id);
      } else {
        state.revealedIds.delete(question.id);
      }
    });

    item.append(checkWrap, body, reveal);
    fragment.append(item);
  });
  elements.bankList.replaceChildren(fragment);
}

function updateSelectionSummary() {
  const ids = [...state.selectedIds].filter((id) => state.byId.has(id));
  elements.selectedCount.textContent = String(ids.length);
  elements.startCustomButton.disabled = ids.length === 0;
  elements.practiceCustomButton.disabled = state.customIds.length === 0;

  const counts = { knowledge: 0 };
  ids.forEach((id) => {
    const category = state.byId.get(id)?.category;
    if (category in counts) {
      counts[category] += 1;
    }
  });
  const labels = { knowledge: "知识问答" };
  const fragment = document.createDocumentFragment();
  Object.entries(counts).forEach(([category, count]) => {
    const row = document.createElement("div");
    const label = document.createElement("span");
    label.textContent = labels[category];
    const number = document.createElement("strong");
    number.textContent = String(count);
    row.append(label, number);
    fragment.append(row);
  });
  elements.selectionBreakdown.replaceChildren(fragment);
}

function selectVisible() {
  filteredQuestions().forEach((question) => state.selectedIds.add(question.id));
  persist();
  renderBankList();
  updateSelectionSummary();
  showToast("已加入当前列表中的题目");
}

function clearSelection() {
  state.selectedIds.clear();
  persist();
  renderBankList();
  updateSelectionSummary();
}

function selectWrongQuestions() {
  const ids = wrongIds();
  if (!ids.length) {
    showToast("当前没有错题");
    return;
  }
  state.selectedIds = new Set(ids);
  persist();
  renderBankList();
  updateSelectionSummary();
  showToast(`已选入 ${ids.length} 道错题`);
}

function startCustomTest() {
  const ids = state.questions
    .filter((question) => state.selectedIds.has(question.id))
    .map((question) => question.id);
  if (!ids.length) {
    showToast("请先选择题目");
    return;
  }
  state.customIds = ids;
  state.customName = elements.customName.value.trim() || "我的自测题";
  state.scope = "custom";
  state.mode = "sequence";
  state.activeMode = "custom";
  state.sessionDone = new Set();
  state.order = [...ids];
  state.currentId = ids[0];
  updateModeButtons();
  persist();
  setView("practice");
  renderPractice();
}

function practiceSavedCustom() {
  if (!state.customIds.length) {
    showToast("还没有保存自选题库");
    return;
  }
  state.scope = "custom";
  state.mode = "sequence";
  state.activeMode = "custom";
  state.sessionDone = new Set();
  state.order = state.customIds.filter((id) => state.byId.has(id));
  state.currentId = state.order[0] || null;
  updateModeButtons();
  persist();
  setView("practice");
  renderPractice();
}

function showToast(message) {
  window.clearTimeout(state.toastTimer);
  elements.toast.textContent = message;
  elements.toast.classList.add("is-visible");
  state.toastTimer = window.setTimeout(() => {
    elements.toast.classList.remove("is-visible");
  }, 2200);
}

elements.navButtons.forEach((button) => {
  button.addEventListener("click", () => {
    setView(button.dataset.view);
    if (button.dataset.view === "library") {
      renderLibrary();
    } else if (button.dataset.view === "appendix") {
      renderAppendix();
    }
  });
});

elements.modeButtons.forEach((button) => {
  button.addEventListener("click", () => changeMode(button.dataset.mode));
});

elements.scopeSelect.addEventListener("change", () => changeScope(elements.scopeSelect.value));
elements.answerForm.addEventListener("submit", submitAnswer);
elements.answerInput.addEventListener("input", () => {
  updateInputCount();
  if (state.currentId) {
    state.drafts[state.currentId] = elements.answerInput.value;
    persist();
  }
});
elements.answerInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    elements.answerForm.requestSubmit();
  }
});
elements.nextButton.addEventListener("click", nextQuestion);
elements.skipButton.addEventListener("click", showAnswer);
elements.reviewButton.addEventListener("click", startReview);
elements.reviewWrongButton.addEventListener("click", startReview);
elements.restartRoundButton.addEventListener("click", restartRound);
elements.resetButton.addEventListener("click", () => elements.resetDialog.showModal());
elements.confirmResetButton.addEventListener("click", resetProgress);
elements.openLibraryFromEmpty.addEventListener("click", () => setView("library"));

elements.bankSearch.addEventListener("input", () => {
  state.search = elements.bankSearch.value;
  renderBankList();
});
elements.bankFilters.forEach((button) => {
  button.addEventListener("click", () => {
    state.activeFilter = button.dataset.filter;
    renderBankList();
  });
});
elements.selectVisibleButton.addEventListener("click", selectVisible);
elements.clearSelectionButton.addEventListener("click", clearSelection);
elements.selectWrongButton.addEventListener("click", selectWrongQuestions);
elements.startWrongTestButton.addEventListener("click", startReview);
elements.startCustomButton.addEventListener("click", startCustomTest);
elements.practiceCustomButton.addEventListener("click", practiceSavedCustom);
elements.customName.addEventListener("input", () => {
  state.customName = elements.customName.value;
  persist();
});

init();
