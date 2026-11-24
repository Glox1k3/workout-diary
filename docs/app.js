const screen = document.querySelector('#screen');
const notice = document.querySelector('#notice');
const logout = document.querySelector('#logout');
const demo = document.body.dataset.mode === 'demo';
const storageKey = 'workout-diary-demo-v1';
const dateFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long', timeZone: 'UTC' });
const numberFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
let routeVersion = 0;

document.querySelector('#demo').hidden = !demo;
document.querySelector('#api-link').hidden = demo;

class RequestError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

function demoWorkouts() {
  const stored = localStorage.getItem(storageKey);
  return stored === null ? ({
  "workouts": [
    {"id": 3, "title": "Спина и плечи", "date": "2026-11-28", "exercises": [{"name": "Тяга верхнего блока", "sets": 3, "reps": 12, "weight_kg": "35.00"}, {"name": "Жим гантелей сидя", "sets": 3, "reps": 10, "weight_kg": "12.00"}]},
    {"id": 2, "title": "Ноги и корпус", "date": "2026-11-25", "exercises": [{"name": "Приседания со штангой", "sets": 4, "reps": 8, "weight_kg": "45.00"}, {"name": "Румынская тяга", "sets": 3, "reps": 10, "weight_kg": "40.00"}, {"name": "Скручивания", "sets": 3, "reps": 15, "weight_kg": "0.00"}]},
    {"id": 1, "title": "Грудь и руки", "date": "2026-11-22", "exercises": [{"name": "Жим штанги лёжа", "sets": 4, "reps": 8, "weight_kg": "40.00"}, {"name": "Сгибание рук с гантелями", "sets": 3, "reps": 12, "weight_kg": "8.00"}]}
  ]
}).workouts : JSON.parse(stored);
}

async function workouts(method = 'GET', id, data) {
  const rows = await demoWorkouts();
  const index = rows.findIndex((row) => row.id === id);
  if (id && index === -1) throw new RequestError('Тренировка не найдена.', 404);
  if (method === 'GET') return id ? rows[index] : { workouts: rows };
  const saved = { ...data, id: id ?? (Math.max(0, ...rows.map((row) => row.id)) + 1) };
  if (method === 'POST') rows.push(saved);
  if (method === 'PUT') rows[index] = saved;
  if (method === 'DELETE') rows.splice(index, 1);
  rows.sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  localStorage.setItem(storageKey, JSON.stringify(rows));
  return saved;
}

function displayDate(value) {
  return dateFormat.format(new Date(`${value}T00:00:00Z`));
}

function workoutDate(target, value) {
  target.dateTime = value;
  target.textContent = displayDate(value);
}

function showNotice(message = '', error = false) {
  notice.textContent = message;
  notice.classList.toggle('notice--error', error);
  notice.hidden = !message;
}

function setScreen(title, content, focus = false) {
  screen.innerHTML = content;
  const heading = screen.querySelector('h1');
  heading.id = 'page-title';
  heading.tabIndex = -1;
  heading.textContent = title;
  if (focus) heading.focus({ preventScroll: true });
}

function backLink(label, href = '#history') {
  return `<a class="button button--plain back" href="${href}">${label}</a>`;
}

function history(rows, focus) {
  setScreen('Мои тренировки', `
    <div class="heading"><div><h1></h1><p>История занятий и выполненные упражнения</p></div>
      <a class="button button--primary" href="#new">Добавить тренировку</a></div>
    <div class="cards"></div><p class="state" hidden>История пока пуста. Добавьте первую тренировку.</p>`, focus);
  screen.querySelector('.state').hidden = rows.length > 0;
  const cards = screen.querySelector('.cards');
  for (const row of rows) {
    const card = document.createElement('article');
    card.className = 'card';
    card.innerHTML = '<time></time><h2></h2><p class="summary"></p><a class="button button--plain">Открыть</a>';
    workoutDate(card.querySelector('time'), row.date);
    card.querySelector('h2').textContent = row.title;
    card.querySelector('.summary').textContent = `Упражнений: ${row.exercises.length}`;
    const link = card.querySelector('a');
    link.href = `#workout/${row.id}`;
    link.setAttribute('aria-label', `Открыть тренировку «${row.title}»`);
    cards.append(card);
  }
}

function detail(row, focus) {
  setScreen(row.title, `${backLink('Все тренировки')}
    <div class="heading"><div><h1></h1><p><time></time></p></div></div>
    <article class="panel"><h2>Упражнения</h2><ul class="exercise-list"></ul></article>
    <div class="actions detail-actions"><a class="button button--primary" href="#edit/${row.id}">Редактировать</a>
      <button class="button button--plain button--danger" type="button">Удалить</button></div>`, focus);
  workoutDate(screen.querySelector('time'), row.date);
  const list = screen.querySelector('ul');
  for (const exercise of row.exercises) {
    const item = document.createElement('li');
    item.innerHTML = '<strong></strong><span class="exercise-list__numbers"></span>';
    item.querySelector('strong').textContent = exercise.name;
    item.querySelector('span').textContent = `${exercise.sets} × ${exercise.reps} · ${numberFormat.format(exercise.weight_kg)} кг`;
    list.append(item);
  }
  const remove = screen.querySelector('button');
  remove.addEventListener('click', async () => {
    if (!window.confirm(`Удалить тренировку «${row.title}»?`)) return;
    remove.disabled = true;
    try {
      await workouts('DELETE', row.id);
      location.hash = 'history';
      showNotice('Тренировка удалена.');
    } catch (error) {
      showNotice(error.message, true);
      remove.disabled = false;
    }
  });
}

function formError(target, error) {
  target.textContent = error.message;
  target.hidden = false;
}

function workoutForm(row, focus) {
  const destination = row ? `#workout/${row.id}` : '#history';
  setScreen(row ? 'Редактировать тренировку' : 'Новая тренировка', `${backLink(row ? 'К тренировке' : 'Все тренировки', destination)}
    <div class="heading"><div><h1></h1><p>Запишите дату занятия, упражнения и нагрузку.</p></div></div>
    <form class="form panel">
      <div class="form__fields"><label class="field">Название тренировки<input name="title" required maxlength="120" placeholder="Например, ноги и корпус"></label>
      <label class="field">Дата<input name="date" type="date" required></label></div>
      <h2>Упражнения</h2><div class="form__exercises"></div>
      <div><button class="button button--plain" type="button" id="add-exercise">Добавить упражнение</button></div>
      <p class="error" role="alert" hidden></p>
      <div class="actions"><button class="button button--primary" type="submit">Сохранить</button>
      <a class="button button--plain" href="${destination}">Отмена</a></div>
    </form>`, focus);
  const form = screen.querySelector('form');
  const fields = form.querySelector('.form__exercises');
  const add = form.querySelector('#add-exercise');
  const submit = form.querySelector('[type=submit]');
  const feedback = form.querySelector('[role=alert]');
  if (row) {
    form.elements.title.value = row.title;
    form.elements.date.value = row.date;
  }

  function numberExercises() {
    const exercises = Array.from(fields.children);
    exercises.forEach((exercise, index) => {
      exercise.querySelector('legend').textContent = `Упражнение ${index + 1}`;
      const remove = exercise.querySelector('button');
      remove.hidden = exercises.length === 1;
      remove.setAttribute('aria-label', `Убрать упражнение ${index + 1}`);
    });
    add.disabled = exercises.length >= 100;
  }

  function addExercise(values = {}, moveFocus = false) {
    const exercise = document.querySelector('#exercise-template').content.firstElementChild.cloneNode(true);
    for (const input of exercise.querySelectorAll('input')) input.value = values[input.name] ?? '';
    exercise.querySelector('button').addEventListener('click', () => {
      const neighbor = exercise.previousElementSibling ?? exercise.nextElementSibling;
      exercise.remove();
      numberExercises();
      neighbor.querySelector('input').focus();
    });
    fields.append(exercise);
    numberExercises();
    if (moveFocus) exercise.querySelector('input').focus();
  }

  for (const exercise of row?.exercises ?? [{}]) addExercise(exercise);
  add.addEventListener('click', () => addExercise({}, true));
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const exercises = Array.from(fields.children, (field) => Object.fromEntries(
      Array.from(field.querySelectorAll('input'), (input) => [input.name, input.value.trim()]),
    ));
    const data = { title: form.elements.title.value.trim(), date: form.elements.date.value, exercises };
    if (!data.title || exercises.some((exercise) => !exercise.name)) {
      formError(feedback, new Error('Проверьте названия тренировки и упражнений.'));
      return;
    }
    submit.disabled = true;
    submit.textContent = 'Сохранение…';
    feedback.hidden = true;
    try {
      const saved = await workouts(row ? 'PUT' : 'POST', row?.id, data);
      location.hash = `workout/${saved.id}`;
      showNotice('Тренировка сохранена.');
    } catch (error) {
      formError(feedback, error);
    } finally {
      submit.disabled = false;
      submit.textContent = 'Сохранить';
    }
  });
}

async function render(focus = false) {
  const version = ++routeVersion;
  const route = location.hash.slice(1) || 'history';
  const match = route.match(/^(workout|edit)\/([1-9]\d*)$/);
  screen.setAttribute('aria-busy', 'true');
  setScreen('Дневник тренировок', '<div class="heading"><h1></h1></div><p class="state" role="status">Загрузка…</p>');
  try {
    const result = await workouts('GET', match ? Number(match[2]) : undefined);
    if (version !== routeVersion) return;
    logout.hidden = demo;
    if (route === 'new') workoutForm(null, focus);
    else if (match?.[1] === 'edit') workoutForm(result, focus);
    else if (match) detail(result, focus);
    else history(result.workouts, focus);
  } catch (error) {
    if (version !== routeVersion) return;
    {
      setScreen('Не удалось загрузить данные', '<div class="heading"><h1></h1></div><div class="state"><p class="error" role="alert"></p><button class="button button--plain" type="button">Повторить</button> <a class="button button--plain" href="#history">К истории</a></div>', focus);
      screen.querySelector('[role=alert]').textContent = error.message;
      screen.querySelector('button').addEventListener('click', () => render(true));
    }
  } finally {
    if (version === routeVersion) screen.removeAttribute('aria-busy');
  }
}

window.addEventListener('hashchange', () => {
  window.scrollTo(0, 0);
  render(true);
});
render();
