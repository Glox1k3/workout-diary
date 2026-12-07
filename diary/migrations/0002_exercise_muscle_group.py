from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("diary", "0001_initial")]

    operations = [
        migrations.AddField(
            model_name="exercise",
            name="muscle_group",
            field=models.PositiveSmallIntegerField(blank=True, null=True),
        ),
    ]
