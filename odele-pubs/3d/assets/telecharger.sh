#!/bin/sh
# Personnages et animations Mixamo (redistribués sur Hugging Face, dataset Leeoo/mixamo-rigs-clips).
# Non versionnés (gros fichiers, pas de redistribution) : à retélécharger dans chaque nouveau conteneur.
cd "$(dirname "$0")" && mkdir -p char anim
B=https://huggingface.co/datasets/Leeoo/mixamo-rigs-clips/resolve/main
for n in $(cat liste-char.txt); do [ -s char/$n.glb ] || curl -sfL -o char/$n.glb "$B/char/$n.glb" || echo "échec $n"; done
for n in $(cat liste-anim.txt); do [ -s anim/$n.glb ] || curl -sfL -o anim/$n.glb "$B/anim/$n.glb" || echo "échec $n"; done
