from django.db import migrations, models


def speed_zero_to_video_mode(apps, schema_editor):
    """Following the video used to be saved as speed 0."""
    Song = apps.get_model('songs', 'Song')
    Song.objects.filter(scroll_speed=0).update(scroll_mode='video', scroll_speed=4)


def video_mode_to_speed_zero(apps, schema_editor):
    Song = apps.get_model('songs', 'Song')
    Song.objects.filter(scroll_mode='video').update(scroll_speed=0)


class Migration(migrations.Migration):

    dependencies = [
        ('songs', '0004_song_line_times'),
    ]

    operations = [
        migrations.AddField(
            model_name='song',
            name='scroll_mode',
            field=models.CharField(default='manual', max_length=10),
        ),
        migrations.RunPython(speed_zero_to_video_mode, video_mode_to_speed_zero),
    ]
