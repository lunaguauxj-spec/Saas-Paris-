# Format d'import canonique SportIQ (JSON)

Un lot JSON importé par `cli import json lot.json` ou par `POST /api/admin/import/json` doit respecter l'interface `IngestPayload` (`apps/api/src/ingest/types.ts`). Les types détaillés sont dans `packages/engine/src/core/types.ts`.

Toutes les dates sont au format ISO 8601 UTC. Les identifiants sont libres mais doivent rester **stables** d'un import à l'autre.

```jsonc
{
  "source": { "id": "ma-source", "name": "Fournisseur X", "reliability": 0.9, "kind": "licensed", "license": "…" },
  "participants": [
    { "id": "bb:nba:bos", "name": "Boston Celtics", "sport": "basketball", "aliases": ["Celtics", "BOS"] }
  ],
  "players": [{ "id": "bb:nba:p1628369", "name": "Jayson Tatum", "teamId": "bb:nba:bos", "position": "F" }],
  "events": [
    {
      "id": "nba:2026-11-30:bos-nyk", "sport": "basketball", "competition": "NBA",
      "startTime": "2026-11-30T00:30:00Z", "status": "scheduled",
      "home": { "id": "bb:nba:bos", "name": "Boston Celtics" },
      "away": { "id": "bb:nba:nyk", "name": "New York Knicks" },
      "sourceId": "ma-source"
    }
  ],
  "teamMatches": [
    {
      "id": "nba:g123", "sport": "basketball", "competition": "NBA", "date": "2026-11-20T00:30:00Z",
      "homeId": "bb:nba:bos", "awayId": "bb:nba:mia", "homeScore": 112, "awayScore": 104,
      "stats": { "home": { "possessions": 98 }, "away": { "possessions": 98 } },
      "sourceId": "ma-source"
    }
  ],
  "playerGames": [
    {
      "playerId": "bb:nba:p1628369", "matchId": "nba:g123", "date": "2026-11-20T00:30:00Z",
      "teamId": "bb:nba:bos", "opponentId": "bb:nba:mia", "home": true, "minutes": 36, "started": true,
      "stats": { "points": 31, "rebounds": 9, "assists": 5, "threes_made": 4, "steals": 1, "blocks": 0 },
      "sourceId": "ma-source"
    }
  ],
  "availability": [
    { "playerId": "bb:nba:p1", "teamId": "bb:nba:bos", "status": "out", "reason": "cheville", "sourceId": "ma-source", "reportedAt": "2026-11-29T18:00:00Z" }
  ],
  "lineups": [
    { "eventId": "nba:2026-11-30:bos-nyk", "teamId": "bb:nba:bos", "confirmed": true, "starters": ["bb:nba:p1628369"], "sourceId": "ma-source", "reportedAt": "2026-11-30T00:00:00Z" }
  ],
  "odds": [
    { "eventId": "nba:2026-11-30:bos-nyk", "bookmaker": "Book", "market": "moneyline", "selection": "home", "decimalOdds": 1.62, "capturedAt": "2026-11-29T20:00:00Z", "sourceId": "ma-source" }
  ],
  "results": [
    { "eventId": "nba:2026-11-30:bos-nyk", "homeScore": 118, "awayScore": 109, "sourceId": "ma-source", "recordedAt": "2026-11-30T03:00:00Z",
      "playerStats": { "bb:nba:p1628369": { "minutes": 37, "points": 28, "rebounds": 11, "assists": 6 } } }
  ]
}
```

## Clés statistiques reconnues

- **Équipes** : `shots`, `shots_on_target`, `corners`, `yellow_cards`, `red_cards`, `fouls`, `xg`, `possessions`, `shots_on_goal`, `pim`, `power_play_goals`.
- **Joueurs** : `goals`, `assists`, `shots`, `shots_on_target`, `xg`, `xa`, `points`, `rebounds`, `steals`, `blocks`, `turnovers`, `threes_made`, `threes_attempted`, `saves`, `shots_against`, `goals_against`.

## Particularités par sport

- **Hockey** : renseigner `decidedIn` (`regulation`, `overtime`, `shootout`). Le score final suit la convention LNH : le but de la séance de tirs au but est compté.
- **Tennis** : utiliser `tennisMatches`, avec `winnerStats` et `loserStats` (`servePoints`, `firstWon`, `secondWon`…), la `surface` et `bestOf`. Pour les événements, renseigner `surface`, `bestOf`, `tour`, `setTieBreak` et `finalSetTieBreak` (`tb7`, `tb10` ou `advantage`).
- **Marchés de cotes** : utiliser les identifiants SportIQ (`match_result`, `moneyline`, `match_winner`, `total_goals`, `total_points`, `handicap`, `spread`, `puck_line`…). Pour un handicap, `selection` vaut `home` ou `away` et `line` est la ligne appliquée à ce côté.

## Rattachement des résultats

Un match importé dans `teamMatches` est rattaché automatiquement à l'événement suivi qui a les mêmes participants, à ± 36 h (± 96 h pour le tennis). C'est ce qui déclenche la résolution des prévisions pour la calibration.
