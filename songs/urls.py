from django.urls import path
from . import views

urlpatterns = [
    path('', views.index, name='index'),
    path('api/search/lyrics/', views.lyrics_search, name='lyrics_search'),
    path('api/search/videos/', views.video_search, name='video_search'),
    path('api/songs/', views.songs_collection, name='songs_collection'),
    path('api/songs/<int:song_id>/', views.song_detail, name='song_detail'),
    path('api/songs/<int:song_id>/line-times/', views.song_line_times, name='song_line_times'),
    path('api/songs/<int:song_id>/words/', views.song_words, name='song_words'),
    path('api/romanize/', views.romanize_text, name='romanize_text'),
]
