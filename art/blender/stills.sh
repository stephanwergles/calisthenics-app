#!/bin/zsh
# Standbilder für Listen und Kacheln aus der aktuellen 3D-Bewegung: art/blender/stills.sh [<übung> …]
# (ohne Argumente: alle Übungen aus src/seed/catalog.json). Ergebnis: public/clip-stills/<übung>.jpg (800×600,
# Hintergrund #1a1a1a) – dasselbe Bild nach 1 s, das früher aus dem Clip geschnitten wurde, aber direkt gerendert,
# damit Standbild und 3D-Figur immer zur selben Bewegung gehören. Ändert sich eine Bewegung: 3D und Standbild neu.
# Wie export3d.sh: Skriptstand eingefroren, vor dem Rendern muss die Anatomie-Prüfung bestehen (FORCE=1 übergeht sie).
set -e
zmodload zsh/parameter   # jobstates: laufende Hintergrundjobs zählen (`jobs` in einer Pipe sieht keine)
cd "${0:A:h}/../.."
BL=art/vendor/Blender.app/Contents/MacOS/Blender
BLEND=(art/vendor/human-base-meshes-bundle-v*/human_base_meshes_bundle.blend)
OUT=public/clip-stills; LOG=art/out/stills; mkdir -p $OUT $LOG
snap=$(mktemp -d art/out/clips/.skripte.XXXX); cp art/blender/lever.py art/blender/moves.py $snap/
ids=("$@")
(( $#ids )) || ids=($(python3 -c "import json;print(' '.join(e['id'] for e in json.load(open('src/seed/catalog.json'))['exercises']))"))
one() {
  local ex=$1 dir=$LOG/.tmp/$1; rm -rf $dir; mkdir -p $dir
  if [[ -z $FORCE ]]; then
    local verdict=$($BL -b $BLEND[1] --python $snap/lever.py -- check $ex $dir 2>&1 | grep "^PRUEFUNG")
    if [[ $verdict != *" ok" ]]; then echo "$ex: kein Standbild – $verdict"; return; fi
  fi
  $BL -b $BLEND[1] --python $snap/lever.py -- poster $ex $dir > $LOG/$ex.log 2>&1 || { echo "$ex: Blender-Fehler, siehe $LOG/$ex.log"; return }
  ffmpeg -y -loglevel error -f lavfi -i color=c=0x1a1a1a:s=800x600 -i $dir/$ex.png \
    -filter_complex "[0][1]overlay=shortest=1" -frames:v 1 -q:v 4 $OUT/$ex.jpg
  rm -rf $dir $LOG/$ex.log
  echo "$ex: $(stat -f %z $OUT/$ex.jpg) Bytes"
}
for ex in $ids; do
  while (( ${#${(M)jobstates:#running:*}} >= ${JOBS:-2} )); do sleep 1; done
  one $ex &
done
wait
rm -rf $snap $LOG/.tmp
