/**
 * @sportiq/engine — SportIQ Probability Engine.
 * Modèles statistiques réels (aucune probabilité générée par un LLM), incertitude, calibration.
 */
export * from './core/types.ts';
export { ProbabilityEngine, estimateId, prepareSport, type EngineOptions, type PreparedEvent, type CalibrationLookup } from './engine.ts';
export { ENGINE_NAME, ENGINE_VERSION } from './version.ts';
export { specKey } from './models/common.ts';
export { resolveScenario } from './calibration/resolve.ts';
export { calibrationReport, groupedCalibration, MIN_CALIBRATION_SAMPLE, type CalibrationReport, type ReliabilityBin, type ResolvedPrediction } from './calibration/metrics.ts';
export { devig, impliedProbability, overround, type DevigMethod } from './odds/devig.ts';
export { compareOdds, ODDS_DISCLAIMER, type OddsComparison, type MarketComparison, type SelectionComparison } from './odds/compare.ts';
export { nameKey, slugId, AliasRegistry, normalizeStats, toIsoDate } from './data/normalize.ts';
export { validateTeamMatches, validateTennisMatches, validatePlayerGames } from './data/validate.ts';
export { regulationScore } from './models/hockey/model.ts';
export { parseSets } from './models/tennis/model.ts';
export { SYNTHETIC_SOURCE, generateFootballLeague } from './synthetic/football.ts';
export { generateTennisTour } from './synthetic/tennis.ts';
export { generateBasketballLeague, generateHockeyLeague } from './synthetic/teamsports.ts';
export { FOOTBALL_DEFAULTS } from './models/football/model.ts';
export { TENNIS_DEFAULTS } from './models/tennis/model.ts';
export { BASKETBALL_DEFAULTS } from './models/basketball/model.ts';
export { HOCKEY_DEFAULTS } from './models/hockey/model.ts';
export { backtestTeamSport, backtestTennis, teamMatchResult, tennisMatchResult, type BacktestRow, type BacktestOptions } from './calibration/backtest.ts';
