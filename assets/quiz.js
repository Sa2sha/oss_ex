const masteryThreshold = 4;
const storageKey = "os-exam-progress-v1";
const questionPanel = document.querySelector("#question");
const statisticsPanel = document.querySelector("#statistics");
const streakList = document.querySelector("#question-streaks");
const masteredCount = document.querySelector("#mastered-count");
const answerStatus = document.querySelector("#answer-status");

const instructions = {
  single: "Выберите один вариант",
  multiple: "Выберите все подходящие варианты",
  text: "Впишите ответ",
  match: "Установите соответствия",
  drag: "Перетащите слово или выберите его и нажмите на пропуск",
};

function element(tag, className = "", text = "") {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function shuffle(items, previousOrder) {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  if (previousOrder && shuffled.length > 1 &&
      shuffled.every((item, index) => item === previousOrder[index])) {
    const other = 1 + Math.floor(Math.random() * (shuffled.length - 1));
    [shuffled[0], shuffled[other]] = [shuffled[other], shuffled[0]];
  }
  return shuffled;
}

function mark(node, correct) {
  node.classList.add(correct ? "answer-correct" : "answer-incorrect");
}

function showCorrection(container, answer) {
  container.append(element("span", "inline-correction", `✓ ${answer}`));
}

function renderChoices(question, container, orderForAttempt) {
  const list = element("div", "options-list");
  const correctAnswers = new Set([question.correct].flat());
  const choices = orderForAttempt("options", question.options).map((text) => {
    const label = element("label", "option");
    const input = element("input", "choice-input");
    input.type = question.type === "single" ? "radio" : "checkbox";
    input.name = "answer";
    const marker = element("span", "choice-marker");
    marker.setAttribute("aria-hidden", "true");
    label.append(input, element("span", "option-text", text), marker);
    list.append(label);
    return { label, input, marker, expected: correctAnswers.has(text) };
  });
  container.append(list);

  return {
    hasAnswer: () => choices.some(({ input }) => input.checked),
    check() {
      for (const { label, input, marker, expected } of choices) {
        if (expected || input.checked) {
          mark(label, expected);
          marker.textContent = expected ? "✓" : "✗";
        }
      }
      return choices.every(({ input, expected }) => input.checked === expected);
    },
  };
}

function renderText(question, container) {
  const input = element("input", "text-input");
  input.type = "text";
  input.autocomplete = "off";
  input.placeholder = "Введите ответ";
  input.setAttribute("aria-label", "Ответ");
  container.append(input);

  return {
    hasAnswer: () => Boolean(input.value.trim()),
    check() {
      const correct = input.value.trim().toLowerCase() === question.correct.trim().toLowerCase();
      mark(input, correct);
      if (!correct) showCorrection(container, question.correct);
      return correct;
    },
  };
}

function renderMatching(question, container, orderForAttempt) {
  const rights = orderForAttempt("rights", new Set(question.pairs.map(({ right }) => right)));
  const list = element("div", "match-pairs");
  const pairs = orderForAttempt("pairs", question.pairs).map(({ left, right }) => {
    const row = element("label", "match-pair");
    const answer = element("span", "match-answer");
    const select = element("select", "match-select");
    select.add(new Option("Выберите соответствие", ""));
    rights.forEach((value) => select.add(new Option(value)));
    answer.append(select);
    row.append(element("span", "match-left", left), answer);
    list.append(row);
    return { select, answer, right };
  });
  container.append(list);

  return {
    hasAnswer: () => pairs.some(({ select }) => select.value),
    check() {
      let allCorrect = true;
      for (const { select, answer, right } of pairs) {
        const correct = select.value === right;
        mark(select, correct);
        if (!correct) showCorrection(answer, right);
        allCorrect &&= correct;
      }
      return allCorrect;
    },
  };
}

function renderGaps(question, container, orderForAttempt) {
  const passage = element("p", "text-with-gaps");
  const bank = element("div", "words-container");
  const gaps = [];
  let selectedWord = null;

  function chooseWord(button) {
    selectedWord?.setAttribute("aria-pressed", "false");
    selectedWord = button;
    selectedWord?.setAttribute("aria-pressed", "true");
  }

  for (const word of orderForAttempt("words", question.words)) {
    const button = element("button", "draggable-word", word);
    button.type = "button";
    button.draggable = true;
    button.setAttribute("aria-pressed", "false");
    button.addEventListener("click", () => chooseWord(selectedWord === button ? null : button));
    button.addEventListener("dragstart", (event) => {
      event.dataTransfer.setData("text/plain", word);
    });
    bank.append(button);
  }

  for (const part of question.text.split(/(\{\d+\})/)) {
    const placeholder = part.match(/^\{(\d+)\}$/);
    if (!placeholder) {
      passage.append(part);
      continue;
    }

    const number = Number(placeholder[1]);
    const wrapper = element("span", "gap-wrapper");
    const button = element("button", "word-gap", `[${number}]`);
    button.type = "button";
    const gap = { wrapper, button, word: "", expected: question.correct[number - 1] };
    const fill = (word) => {
      gap.word = word;
      button.textContent = word || `[${number}]`;
      button.setAttribute("aria-label", `Пропуск ${number}, ${word || "пусто"}`);
      chooseWord(null);
      container.dispatchEvent(new Event("input", { bubbles: true }));
    };

    button.setAttribute("aria-label", `Пропуск ${number}, пусто`);
    button.addEventListener("click", () => fill(selectedWord?.textContent ?? ""));
    button.addEventListener("dragover", (event) => {
      if (!button.disabled) event.preventDefault();
    });
    button.addEventListener("drop", (event) => {
      event.preventDefault();
      if (button.disabled) return;
      const word = event.dataTransfer.getData("text/plain");
      if (question.words.includes(word)) fill(word);
    });
    wrapper.append(button);
    passage.append(wrapper);
    gaps.push(gap);
  }
  container.append(passage, bank);

  return {
    hasAnswer: () => gaps.some(({ word }) => word),
    check() {
      chooseWord(null);
      for (const button of bank.children) button.draggable = false;
      let allCorrect = true;
      for (const { wrapper, button, word, expected } of gaps) {
        const correct = word === expected;
        mark(button, correct);
        if (!correct) showCorrection(wrapper, expected);
        allCorrect &&= correct;
      }
      return allCorrect;
    },
  };
}

const renderAnswers = {
  single: renderChoices,
  multiple: renderChoices,
  text: renderText,
  match: renderMatching,
  drag: renderGaps,
};

function loadProgress() {
  try {
    return JSON.parse(localStorage.getItem(storageKey)) ?? {};
  } catch {
    return {};
  }
}

function startQuiz(questions) {
  const saved = loadProgress();
  const lastOrders = new Map();
  const streaks = new Map(questions.map(({ id }) => {
    const streak = saved.streaks?.[id];
    return [id, Number.isInteger(streak) && streak >= 0 && streak <= masteryThreshold ? streak : 0];
  }));
  const savedIndex = questions.findIndex(({ id }) => id === saved.currentId);
  let currentIndex = nextActiveIndex(Math.max(savedIndex, 0));

  function nextActiveIndex(startIndex) {
    for (let offset = 0; offset < questions.length; offset++) {
      const index = (startIndex + offset) % questions.length;
      if (streaks.get(questions[index].id) < masteryThreshold) return index;
    }
    return -1;
  }

  function saveProgress(resumeIndex) {
    try {
      localStorage.setItem(storageKey, JSON.stringify({
        currentId: questions[resumeIndex]?.id ?? null,
        streaks: Object.fromEntries(streaks),
      }));
    } catch {
      // The quiz still works in this tab when browser storage is unavailable.
    }
  }

  function renderStatistics() {
    let mastered = 0;
    const rows = questions.map(({ id }, index) => {
      const streak = streaks.get(id);
      const isMastered = streak === masteryThreshold;
      const row = element("li", "streak-cell");
      row.classList.toggle("streak-mastered", isMastered);
      if (isMastered) mastered++;
      if (index === currentIndex) row.setAttribute("aria-current", "true");
      row.title = `Вопрос ${id}. Серия ${streak} из ${masteryThreshold}${isMastered ? ". Выучен" : ""}`;
      row.append(
        element("span", "visually-hidden", `Вопрос ${id}. Серия ${streak} из ${masteryThreshold}${isMastered ? ". Выучен" : ""}`),
      );
      const visible = element("span", "streak-values");
      visible.setAttribute("aria-hidden", "true");
      visible.append(element("strong", "", id), element("small", "", `${streak}/${masteryThreshold}`));
      row.append(visible);
      return row;
    });
    masteredCount.textContent = `Выучено ${mastered} из ${questions.length}`;
    streakList.replaceChildren(...rows);
  }

  function renderQuestion(moveFocus = false) {
    answerStatus.textContent = "";
    renderStatistics();
    questionPanel.replaceChildren();

    if (currentIndex === -1) {
      const heading = element("h2", "quiz-heading", "Все вопросы выучены");
      heading.tabIndex = -1;
      questionPanel.append(heading);
      if (moveFocus) heading.focus();
      return;
    }

    const question = questions[currentIndex];
    const heading = element("h2", "quiz-heading", `Вопрос ${question.id} из ${questions.length}`);
    heading.tabIndex = -1;
    const prompt = element("div", "question-text");
    prompt.append(element("p", "", question.question));
    questionPanel.append(heading, prompt);
    if (question.image) {
      const illustration = element("div", "question-image");
      const image = element("img");
      image.src = question.image;
      image.alt = "Иллюстрация к вопросу";
      illustration.append(image);
      questionPanel.append(illustration);
    }
    questionPanel.append(element("p", "quiz-instruction", instructions[question.type]));

    const form = element("form");
    const controls = element("fieldset", "question-component");
    const submit = element("button", "submit-btn", "Ответить");
    submit.type = "submit";
    submit.disabled = true;
    const answer = renderAnswers[question.type](question, controls, (group, items) => {
      const key = `${question.id}:${group}`;
      const order = shuffle(items, lastOrders.get(key));
      lastOrders.set(key, order);
      return order;
    });
    form.append(controls, submit);
    questionPanel.append(form);

    form.addEventListener("input", () => { submit.disabled = !answer.hasAnswer(); });
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (controls.disabled || !answer.hasAnswer()) return;

      const correct = answer.check();
      controls.disabled = true;
      mark(prompt, correct);
      answerStatus.textContent = correct ? "Правильно" : "Неправильно";
      streaks.set(question.id, correct ? streaks.get(question.id) + 1 : 0);
      const nextIndex = correct ? nextActiveIndex(currentIndex + 1) : currentIndex;
      saveProgress(nextIndex);
      renderStatistics();

      const next = element("button", "submit-btn", correct ? "Следующий вопрос" : "Попробовать ещё раз");
      if (nextIndex === -1) next.textContent = "Завершить тренировку";
      next.type = "button";
      next.addEventListener("click", () => {
        currentIndex = nextIndex;
        renderQuestion(true);
      });
      submit.replaceWith(next);
      next.focus();
    });

    if (moveFocus) heading.focus();
  }

  statisticsPanel.hidden = false;
  renderQuestion();
}

async function loadQuiz() {
  try {
    const response = await fetch("./questions.json");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const questions = await response.json();
    if (!Array.isArray(questions) || !questions.length) throw new Error("Список вопросов пуст");
    startQuiz(questions);
  } catch (error) {
    console.error("Ошибка загрузки вопросов", error);
    questionPanel.replaceChildren(element("p", "error-message", "Не удалось загрузить вопросы. Обновите страницу."));
  }
}

loadQuiz();
