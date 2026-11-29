const screen = document.querySelector('#screen');
const notice = document.querySelector('#notice');
const logout = document.querySelector('#logout');
const demo = document.body.dataset.mode === 'demo';
const storageKey = 'workout-diary-demo-v1';
const demoSessionKey = 'workout-diary-demo-session';
const demoAccount = { username: 'демо1', password: 'демо123' };
const collection = './api/workouts/';
const dateFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long', timeZone: 'UTC' });
const numberFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
let routeVersion = 0;
let guest = false;
let loadingDemo;

document.querySelector('#demo').hidden = !demo;
if (!demo) document.querySelector('#api-link').href = './api/';

class RequestError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function request(path, method = 'GET', body) {
  const headers = { Accept: 'application/json' };
  if (method !== 'GET') {
    const { csrfToken } = await request('./api/auth/csrf/');
    headers['X-CSRFToken'] = csrfToken;
  }
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let response;
  try {
    response = await fetch(path, {
      method, headers, credentials: 'same-origin', cache: 'no-store',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new RequestError('Нет связи с сервером. Проверьте подключение и повторите попытку.');
  }
  if (response.status === 204) return null;
  const data = response.headers.get('content-type')?.includes('application/json') ? await response.json() : null;
  if (!response.ok) {
    const fields = Object.values(data?.errors ?? {}).flat().join(' ');
    const prefix = data?.exercise ? `Упражнение ${data.exercise}. ` : '';
    const message = data?.error || (fields && prefix + fields) || `Ошибка сервера (${response.status}). Повторите попытку.`;
    throw new RequestError(message, response.status);
  }
  if (!data) throw new RequestError('Сервер вернул неожиданный ответ.');
  return data;
}

async function demoWorkouts() {
  const stored = localStorage.getItem(storageKey);
  if (stored !== null) return JSON.parse(stored);
  loadingDemo ??= request('./demo.json').then(({ workouts }) => {
    localStorage.setItem(storageKey, JSON.stringify(workouts));
    return workouts;
  }).finally(() => { loadingDemo = undefined; });
  return loadingDemo;
}

async function workouts(method = 'GET', id, data) {
  if (!demo) return request(id ? `${collection}${id}/` : collection, method, data);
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
  return `<a class="back" href="${href}"><span aria-hidden="true">←</span> ${label}</a>`;
}

function history(rows, focus) {
  setScreen('Мои тренировки', `
    <div class="heading heading--history"><h1></h1>
      <a class="button button--primary" href="#new">Добавить тренировку</a></div>
    <div class="workout-list__header" aria-hidden="true"><span>Дата</span><span>Тренировка</span><span>Упражнения</span></div>
    <ul class="workout-list"></ul><p class="state" hidden>История пока пуста. Добавьте первую тренировку.</p>`, focus);
  screen.querySelector('.state').hidden = rows.length > 0;
  screen.querySelector('.workout-list__header').hidden = rows.length === 0;
  const list = screen.querySelector('.workout-list');
  for (const row of rows) {
    const item = document.createElement('li');
    item.innerHTML = `<a class="workout-row"><time></time><h2></h2>
      <span class="workout-row__count"><span class="workout-row__count-label">Упражнений: </span><span></span></span>
      <span class="workout-row__open">Открыть <span aria-hidden="true">→</span></span></a>`;
    const time = item.querySelector('time');
    const count = item.querySelector('.workout-row__count');
    time.id = `workout-date-${row.id}`;
    count.id = `workout-count-${row.id}`;
    workoutDate(time, row.date);
    item.querySelector('h2').textContent = row.title;
    count.lastElementChild.textContent = row.exercises.length;
    const link = item.querySelector('a');
    link.href = `#workout/${row.id}`;
    link.setAttribute('aria-label', `Открыть тренировку «${row.title}»`);
    link.setAttribute('aria-describedby', `${time.id} ${count.id}`);
    list.append(item);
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
    <div class="heading"><h1></h1></div>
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

function auth(register, focus) {
  guest = true;
  logout.hidden = true;
  const accountField = demo
    ? '<label class="field">Логин<input name="username" autocomplete="username" maxlength="80" autocapitalize="none" spellcheck="false" required></label>'
    : '<label class="field">Электронная почта<input type="email" name="email" autocomplete="email" maxlength="254" required></label>';
  setScreen(register ? 'Регистрация' : 'Вход в дневник', `<div class="heading"><h1></h1>${demo ? '<p>Войдите под учебным аккаунтом.</p>' : ''}</div>
    <form class="form form--auth panel"${demo ? ' aria-describedby="demo-credentials"' : ''}>${accountField}
    <label class="field">Пароль<input type="password" name="password" maxlength="256" autocomplete="${register ? 'new-password' : 'current-password'}" required></label>
    <p class="error" role="alert" hidden></p><div class="actions"><button class="button button--primary" type="submit">${register ? 'Зарегистрироваться' : 'Войти'}</button>
    ${demo ? '' : `<a class="button button--plain" href="${register ? '#login' : '#register'}">${register ? 'К входу' : 'Создать аккаунт'}</a>`}</div>
    ${demo ? `<p class="form__hint" id="demo-credentials">Логин <code>${demoAccount.username}</code>, пароль <code>${demoAccount.password}</code></p>` : ''}</form>`, focus);
  const form = screen.querySelector('form');
  const submit = form.querySelector('[type=submit]');
  const feedback = form.querySelector('[role=alert]');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    submit.disabled = true;
    feedback.hidden = true;
    try {
      const values = Object.fromEntries(new FormData(form));
      if (demo) {
        if (values.username.trim() !== demoAccount.username || values.password !== demoAccount.password) {
          throw new Error('Неверный логин или пароль. Используйте данные под кнопкой «Войти».');
        }
        sessionStorage.setItem(demoSessionKey, 'signed-in');
      } else {
        if (register) await request('./api/auth/register/', 'POST', values);
        await request('./api/auth/login/', 'POST', values);
      }
      guest = false;
      logout.hidden = false;
      if (location.hash === '#history') await render(true);
      else location.hash = 'history';
      showNotice(register ? 'Аккаунт создан. Вы вошли в дневник.' : 'Вы вошли в дневник.');
    } catch (error) {
      formError(feedback, error);
    } finally {
      submit.disabled = false;
    }
  });
}

async function render(focus = false) {
  const version = ++routeVersion;
  const route = location.hash.slice(1) || 'history';
  const needsLogin = demo
    ? sessionStorage.getItem(demoSessionKey) !== 'signed-in'
    : route === 'login' || route === 'register' || guest;
  if (needsLogin) {
    screen.removeAttribute('aria-busy');
    auth(!demo && route === 'register', focus);
    return;
  }
  if (demo) logout.hidden = false;
  const match = route.match(/^(workout|edit)\/([1-9]\d*)$/);
  screen.setAttribute('aria-busy', 'true');
  setScreen('Дневник тренировок', '<div class="heading"><h1></h1></div><p class="state" role="status">Загрузка…</p>');
  try {
    const result = await workouts('GET', match ? Number(match[2]) : undefined);
    if (version !== routeVersion) return;
    logout.hidden = false;
    if (route === 'new') workoutForm(null, focus);
    else if (match?.[1] === 'edit') workoutForm(result, focus);
    else if (match) detail(result, focus);
    else history(result.workouts, focus);
  } catch (error) {
    if (version !== routeVersion) return;
    if (!demo && error.status === 401) {
      auth(false, focus);
    } else {
      setScreen('Не удалось загрузить данные', '<div class="heading"><h1></h1></div><div class="state"><p class="error" role="alert"></p><button class="button button--plain" type="button">Повторить</button> <a class="button button--plain" href="#history">К истории</a></div>', focus);
      screen.querySelector('[role=alert]').textContent = error.message;
      screen.querySelector('button').addEventListener('click', () => render(true));
    }
  } finally {
    if (version === routeVersion) screen.removeAttribute('aria-busy');
  }
}

logout.addEventListener('click', async () => {
  logout.disabled = true;
  try {
    if (demo) sessionStorage.removeItem(demoSessionKey);
    else await request('./api/auth/logout/', 'POST');
    if (location.hash === '#login') await render(true);
    else location.hash = 'login';
    showNotice('Вы вышли из дневника.');
  } catch (error) {
    showNotice(error.message, true);
  } finally {
    logout.disabled = false;
  }
});

window.addEventListener('hashchange', () => {
  window.scrollTo(0, 0);
  render(true);
});
render();
