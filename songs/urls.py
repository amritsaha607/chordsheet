from django.urls import path
from . import views

urlpatterns = [
    path('', views.index, name='index'),
    path('api/songs/', views.songs_collection, name='songs_collection'),
    path('api/songs/<int:song_id>/', views.song_detail, name='song_detail'),
]
