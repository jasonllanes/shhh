"""Compress the game's music and UI sounds from Assets/ (WAV) into small MP3s in public/audio/ (what the game actually loads).

    pip install soundfile numpy
    python tools/convert_audio.py

Music  : Assets/Music/blossom.wav        -> public/audio/music/blossom.mp3   (menus, Whispering Forest = the village)
         Assets/Music/regrowth wip.wav   -> public/audio/music/regrowth.mp3  (The Office, Dungeon)
Sounds : the handful of Assets/Sound/UI/*.wav that src/game/sfx.js uses        -> public/audio/ui/<name>.mp3
"""
import os
import sys
import soundfile as sf

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'Assets')
OUT = os.path.join(ROOT, 'public', 'audio')

MUSIC = {'blossom.wav': 'blossom.mp3', 'regrowth wip.wav': 'regrowth.mp3'}
# keep in step with SOUNDS in src/game/sfx.js
UI = ['select_1', 'select_2', 'select_3', 'select_4', 'pop_1', 'pop_2', 'pop_3', 'pop_4', 'click_double_on', 'click_double_on_2', 'cancel',
      'toggle_on', 'toggle_off', 'synth_process_complete', 'synth_warning', 'synth_shut_down', 'synth_confirmation', 'synth_error',
      'sci_fi_disallow', 'sci_fi_confirm']


def convert(src, dst, level):
    data, sr = sf.read(src, always_2d=True, dtype='float32')
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    sf.write(dst, data, sr, format='MP3', subtype='MPEG_LAYER_III', bitrate_mode='VARIABLE', compression_level=level)
    print(f'{os.path.relpath(src, ROOT):45s} {os.path.getsize(src) / 1e6:6.2f} MB -> {os.path.relpath(dst, ROOT):38s} {os.path.getsize(dst) / 1e6:5.2f} MB')


if __name__ == '__main__':
    for name, out in MUSIC.items():
        convert(os.path.join(SRC, 'Music', name), os.path.join(OUT, 'music', out), 0.35)
    for name in UI:
        src = os.path.join(SRC, 'Sound', 'UI', name + '.wav')
        if not os.path.exists(src):
            print('missing', src, file=sys.stderr)
            continue
        convert(src, os.path.join(OUT, 'ui', name + '.mp3'), 0.2)
