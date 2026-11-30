from django.db import models


class Song(models.Model):
    title = models.CharField(max_length=200)
    artist = models.CharField(max_length=200, blank=True, default='')
    content = models.TextField()
    default_transpose = models.IntegerField(default=0)
    simplify_default = models.BooleanField(default=False)
    scroll_speed = models.IntegerField(default=4)
    accidental_mode = models.CharField(max_length=10, default='auto')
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
            'default_transpose': self.default_transpose,
            'simplify_default': self.simplify_default,
            'scroll_speed': self.scroll_speed,
            'accidental_mode': self.accidental_mode,
            'created_at': self.created_at.isoformat(),
            'updated_at': self.updated_at.isoformat(),
        }

    def __str__(self):
        return f'{self.title} - {self.artist}' if self.artist else self.title
