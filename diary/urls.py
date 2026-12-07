import json
from pathlib import Path

from django import forms
from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.http import FileResponse, HttpResponse, JsonResponse
from django.middleware.csrf import get_token
from django.urls import path
from django.utils.html import escape
from django.views.decorators.http import require_GET, require_POST, require_http_methods

from .models import Exercise, User, Workout


class WorkoutForm(forms.Form):
    title = forms.CharField(max_length=120)
    date = forms.DateField(input_formats=["%Y-%m-%d"])


class ExerciseForm(forms.Form):
    name = forms.CharField(max_length=120)
    sets = forms.IntegerField(min_value=1, max_value=2147483647)
    reps = forms.IntegerField(min_value=1, max_value=2147483647)
    weight_kg = forms.DecimalField(min_value=0, max_digits=6, decimal_places=2)
    muscle_group = forms.IntegerField(required=False, min_value=0, max_value=4)


def failure(message, status=400):
    return JsonResponse({"error": message}, status=status)


def payload(request):
    try:
        data = json.loads(request.body)
    except (UnicodeError, ValueError) as exc:
        raise ValidationError("Требуется корректный JSON.") from exc
    if not isinstance(data, dict):
        raise ValidationError("Требуется объект JSON.")
    return data


@require_GET
def csrf(request):
    return JsonResponse({"csrfToken": get_token(request)})


@require_POST
def register(request):
    try:
        data = payload(request)
        email = forms.EmailField(max_length=254).clean(data.get("email")).strip().lower()
        password = data.get("password")
        if not isinstance(password, str) or len(password) > 256:
            return failure("Введите пароль длиной до 256 символов.")
        validate_password(password)
        user = User.objects.create_user(email, password)
    except ValidationError as exc:
        return failure(" ".join(exc.messages))
    except IntegrityError:
        return failure("Этот email уже зарегистрирован.", 409)
    return JsonResponse({"id": user.pk, "email": user.email}, status=201)


@require_POST
def sign_in(request):
    try:
        data = payload(request)
    except ValidationError as exc:
        return failure(exc.messages[0])
    email, password = data.get("email"), data.get("password")
    if not isinstance(email, str) or not isinstance(password, str):
        return failure("Укажите email и пароль.")
    user = authenticate(request, username=email.strip().lower(), password=password)
    if user is None:
        return failure("Неверный email или пароль.", 401)
    login(request, user)
    return JsonResponse({"email": user.email})


@require_POST
def sign_out(request):
    logout(request)
    return HttpResponse(status=204)


@require_GET
def current_session(request):
    if not request.user.is_authenticated:
        return failure("Войдите в систему.", 401)
    return JsonResponse({"email": request.user.email})


def serialize(workout):
    return {
        "id": workout.pk, "title": workout.title, "date": workout.date.isoformat(),
        "exercises": [
            {"id": row.pk, "name": row.name, "sets": row.sets, "reps": row.reps,
             "weight_kg": str(row.weight_kg), "muscle_group": row.muscle_group}
            for row in workout.exercises.all()
        ],
    }


def save_workout(request, workout):
    try:
        data = payload(request)
    except ValidationError as exc:
        return failure(exc.messages[0])
    form = WorkoutForm(data)
    if not form.is_valid():
        return JsonResponse({"errors": form.errors}, status=400)
    exercises = data.get("exercises")
    if not isinstance(exercises, list) or not 1 <= len(exercises) <= 100:
        return failure("Укажите от одного до ста упражнений.")
    rows = []
    for index, row in enumerate(exercises, 1):
        if not isinstance(row, dict):
            return failure(f"Упражнение {index}: требуется объект JSON.")
        exercise = ExerciseForm(row)
        if not exercise.is_valid():
            return JsonResponse({"exercise": index, "errors": exercise.errors}, status=400)
        rows.append(exercise.cleaned_data)
    workout.title = form.cleaned_data["title"]
    workout.date = form.cleaned_data["date"]
    workout.save()
    workout.exercises.all().delete()
    Exercise.objects.bulk_create([Exercise(workout=workout, **row) for row in rows])
    return None


@require_http_methods(["GET", "POST"])
def workouts(request):
    if not request.user.is_authenticated:
        return failure("Войдите в систему.", 401)
    if request.method == "GET":
        own = Workout.objects.filter(user=request.user).prefetch_related("exercises")
        return JsonResponse({"workouts": [serialize(workout) for workout in own]})
    with transaction.atomic():
        workout = Workout(user=request.user)
        error = save_workout(request, workout)
        return error if error is not None else JsonResponse(serialize(workout), status=201)


@require_http_methods(["GET", "PUT", "DELETE"])
def detail(request, pk):
    if not request.user.is_authenticated:
        return failure("Войдите в систему.", 401)
    with transaction.atomic():
        own = Workout.objects.filter(user=request.user, pk=pk)
        if request.method != "GET":
            own = own.select_for_update()
        workout = own.first()
        if workout is None:
            return failure("Тренировка не найдена.", 404)
        if request.method == "DELETE":
            workout.delete()
            return HttpResponse(status=204)
        if request.method == "PUT":
            error = save_workout(request, workout)
            if error is not None:
                return error
        return JsonResponse(serialize(workout))


ROUTES = [
    ("GET", "/api/auth/csrf/", "Получить CSRF-токен"),
    ("POST", "/api/auth/register/", "Зарегистрировать пользователя"),
    ("POST", "/api/auth/login/", "Начать сессию"),
    ("POST", "/api/auth/logout/", "Завершить сессию"),
    ("GET", "/api/auth/session/", "Проверить текущую сессию"),
    ("GET", "/api/workouts/", "Получить историю"),
    ("POST", "/api/workouts/", "Создать тренировку с упражнениями"),
    ("GET", "/api/workouts/{id}/", "Открыть тренировку"),
    ("PUT", "/api/workouts/{id}/", "Обновить тренировку и состав"),
    ("DELETE", "/api/workouts/{id}/", "Удалить тренировку и упражнения"),
]


def html(title, body):
    return HttpResponse(f"""<!doctype html><html lang="ru"><meta charset="utf-8">
    <title>{title}</title><style>
    body{{font:17px system-ui;margin:42px auto;max-width:940px;padding:0 18px;color:#101317}}
    h1{{margin:0 0 20px}} a{{color:#154a7f}} form,article{{padding:16px;border:1px solid #bcc6d0;margin:18px 0}}
    label{{display:block;margin:12px 0}} input,button{{font:inherit;padding:6px}}
    td,th{{text-align:left;padding:9px 14px;border-bottom:1px solid #cfd9e2}}
    small{{color:#414851}} </style><h1>{title}</h1>{body}</html>""")


@require_GET
def index(request):
    return render_frontend("index.html", "server")


@require_GET
def diary_app(request):
    return render_frontend("app.html", "server")


@require_GET
def demo_index(request):
    return render_frontend("app.html", "server-demo")


FRONTEND = Path(__file__).resolve().parents[1] / "docs"


def render_frontend(filename, mode):
    source = (FRONTEND / filename).read_text(encoding="utf-8")
    return HttpResponse(source.replace('data-mode="demo"', f'data-mode="{mode}"', 1))


@require_GET
def frontend_asset(request, filename, content_type):
    return FileResponse((FRONTEND / filename).open("rb"), content_type=content_type)


@require_GET
def api_index(request):
    rows = "".join(f"<tr><td>{method}</td><td><code>{address}</code></td><td>{label}</td></tr>"
                   for method, address, label in ROUTES)
    return html("API дневника тренировок", f"<p><small>{escape(request.build_absolute_uri('/'))}</small></p>"
                '<p><a href="/">На главную</a> · <a href="swagger/">Открыть Swagger UI</a> · <a href="schema/">Схема API</a></p>'
                f"<table><tr><th>Метод</th><th>Адрес</th><th>Назначение</th></tr>{rows}</table>")

urlpatterns = [
    path("", index),
    path("app.html", diary_app),
    path("demo/", demo_index),
    path("landing.css", frontend_asset, {"filename": "landing.css", "content_type": "text/css"}),
    path("images/glox1k3-avatar.jpg", frontend_asset, {
        "filename": "images/glox1k3-avatar.jpg", "content_type": "image/jpeg",
    }),
    path("images/workout-barbell.webp", frontend_asset, {
        "filename": "images/workout-barbell.webp", "content_type": "image/webp",
    }),
    path("about.html", frontend_asset, {"filename": "about.html", "content_type": "text/html; charset=utf-8"}),
    path("about.css", frontend_asset, {"filename": "about.css", "content_type": "text/css"}),
    path("styles.css", frontend_asset, {"filename": "styles.css", "content_type": "text/css"}),
    path("app.js", frontend_asset, {"filename": "app.js", "content_type": "text/javascript"}),
    path("api/", api_index),
    path("api/swagger/", frontend_asset, {"filename": "swagger.html", "content_type": "text/html; charset=utf-8"}),
    path("api/swagger/vendor/swagger-ui/swagger-ui.css", frontend_asset, {
        "filename": "vendor/swagger-ui/swagger-ui.css", "content_type": "text/css",
    }),
    path("api/swagger/vendor/swagger-ui/swagger-ui-bundle.js", frontend_asset, {
        "filename": "vendor/swagger-ui/swagger-ui-bundle.js", "content_type": "text/javascript",
    }),
    path("api/schema/", frontend_asset, {"filename": "openapi.json", "content_type": "application/json"}),
    path("api/auth/csrf/", csrf),
    path("api/auth/register/", register),
    path("api/auth/login/", sign_in),
    path("api/auth/logout/", sign_out),
    path("api/auth/session/", current_session),
    path("api/workouts/", workouts),
    path("api/workouts/<int:pk>/", detail),
]
