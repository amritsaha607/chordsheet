from django.db import migrations


def seed_songs(apps, schema_editor):
    Song = apps.get_model('songs', 'Song')
    if Song.objects.exists():
        return

    Song.objects.create(
        title="Can't Help Falling in Love",
        artist='Elvis Presley',
        content="""[Intro]

C  G  C  C/G

[Verse 1]

C    Em  Am        F     C    G
Wise men say, only fools rush in
    F G     Am   F          C    G    C
But I can't help falling in love with you

[Verse 2]

C     Em   Am       F    C  G
Shall I stay? Would it be a sin
   F G     Am   F          C    G    C
If I can't help falling in love with you

[Bridge]

Em          B7   Em           B7
Like a river flows surely to the sea
Em           B7
Darling so it goes
Em         A7           Dm7      G7
Some things are meant to be

[Verse 3]

C    Em  Am        F     C    G
Take my hand, take my whole life too
    F G     Am   F          C    G    C
For I can't help falling in love with you

[Outro]

    F G     Am   F          C    G    C
For I can't help falling in love with you""",
        default_transpose=0,
        simplify_default=False,
        scroll_speed=4,
        accidental_mode='auto',
    )

    Song.objects.create(
        title='House of the Rising Sun',
        artist='Traditional Folk',
        content="""[Intro]

Am  C/G  D/F#  Fmaj7  Am  E7sus4  E7

[Verse 1]

      Am     C       D/F#        Fmaj7
There is a house in New Orleans
     Am      C/G     E7sus4  E7
They call the Rising Sun
    Am      C       D/F#      Fmaj7
And it's been the ruin of many a poor boy
    Am    E7        Am7   C/G  D/F#  Fmaj7
And God I know I'm one

[Verse 2]

   Am     C        D/F#    Fmaj7
My mother was a tailor
    Am       C/G     E7sus4  E7
She sewed my new blue jeans
   Am     C        D/F#       Fmaj7
My father was a gamblin' man
Am    E7      Am7   C/G  D/F#  Fmaj7
Down in New Orleans

[Verse 3]

        Am     C       D/F#        Fmaj7
Now the only thing a gambler needs
     Am     C/G      E7sus4  E7
Is a suitcase and a trunk
        Am     C       D/F#      Fmaj7
And the only time he's satisfied
   Am      E7     Am7   C/G  D/F#  Fmaj7
Is when he's on a drunk

[Outro]

Am  C/G  D/F#  Fmaj7  Am  E7  Am""",
        default_transpose=0,
        simplify_default=False,
        scroll_speed=4,
        accidental_mode='auto',
    )


def unseed_songs(apps, schema_editor):
    Song = apps.get_model('songs', 'Song')
    Song.objects.filter(
        title__in=["Can't Help Falling in Love", 'House of the Rising Sun']
    ).delete()


class Migration(migrations.Migration):

    dependencies = [
        ('songs', '0001_initial'),
    ]

    operations = [
        migrations.RunPython(seed_songs, unseed_songs),
    ]
