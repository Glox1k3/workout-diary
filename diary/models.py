from django.contrib.auth.models import AbstractBaseUser, BaseUserManager
from django.db import models


class UserManager(BaseUserManager):
    def create_user(self, email, password):
        user = self.model(email=email.strip().lower())
        user.set_password(password)
        user.save(using=self._db)
        return user


class User(AbstractBaseUser):
    email = models.EmailField(unique=True)
    objects = UserManager()
    USERNAME_FIELD = "email"

    class Meta:
        db_table = "users"


class Workout(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="workouts")
    date = models.DateField()
    title = models.CharField(max_length=120)

    class Meta:
        db_table = "workouts"
        ordering = ["-date", "-id"]


class Exercise(models.Model):
    workout = models.ForeignKey(Workout, on_delete=models.CASCADE, related_name="exercises")
    name = models.CharField(max_length=120)
    sets = models.PositiveIntegerField()
    reps = models.PositiveIntegerField()
    weight_kg = models.DecimalField(max_digits=6, decimal_places=2)
    muscle_group = models.PositiveSmallIntegerField(null=True, blank=True)

    class Meta:
        db_table = "workout_exercises"
        ordering = ["id"]
        constraints = [
            models.CheckConstraint(condition=models.Q(sets__gt=0), name="sets_gt_zero"),
            models.CheckConstraint(condition=models.Q(reps__gt=0), name="reps_gt_zero"),
            models.CheckConstraint(condition=models.Q(weight_kg__gte=0), name="weight_gte_zero"),
        ]
