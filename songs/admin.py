from django.contrib import admin
from .models import Song


@admin.register(Song)
class SongAdmin(admin.ModelAdmin):
    list_display = ('title', 'artist', 'default_transpose', 'simplify_default', 'updated_at')
    search_fields = ('title', 'artist', 'content')
