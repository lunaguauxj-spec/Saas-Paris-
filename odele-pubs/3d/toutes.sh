#!/bin/bash
# Rend toutes les séquences 3D (environ 30 min sur 4 cœurs). PY = python avec le paquet bpy. Les images déjà faites sont gardées.
cd "$(dirname "$0")"; PY=${PY:-python3}
for c in bordeaux noir rose; do $PY sequences.py libre $c; done
for c in bordeaux rose; do $PY sequences.py pend $c; done
$PY sequences.py detail bordeaux
for j in tranche dessous zip; do for c in bordeaux noir rose; do $PY sequences.py $j $c; done; done
