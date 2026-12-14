from django.core.validators import RegexValidator
from django.db import models

from .youtube import VIDEO_ID_PATTERN


class Song(models.Model):
    title = models.CharField(max_length=200)
    artist = models.CharField(max_length=200, blank=True, default='')
    content = models.TextField()
    youtube_id = models.CharField(
        'YouTube video ID',
        max_length=11,
        blank=True,
        default='',
        validators=[RegexValidator(VIDEO_ID_PATTERN, 'Enter an 11-character YouTube video ID.')],
    )
    default_transpose = models.IntegerField(default=0)
    simplify_default = models.BooleanField(default=False)
    scroll_mode = models.CharField(max_length=10, default='manual')
    scroll_speed = models.IntegerField(default=4)  # Used in manual mode
    accidental_mode = models.CharField(max_length=10, default='auto')
    # [[line number, seconds]] for the video; null until looked up, empty if nothing matched
    line_times = models.JSONField(null=True, blank=True, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-updated_at', 'title']

    def to_dict(self):
        return {
            'id': self.id,
            'title': self.title,
            'artist': self.artist,
            'content': self.content,
            'youtube_id': self.youtube_id,
            'default_transpose': self.default_transpose,
            'simplify_default': self.simplify_default,
            'scroll_mode': self.scroll_mode,
            'scroll_speed': self.scroll_speed,
            'accidental_mode': self.accidental_mode,
            'created_at': self.created_at.isoformat(),
            'updated_at': self.updated_at.isoformat(),
        }

    def __str__(self):
        return f'{self.title} - {self.artist}' if self.artist else self.title
