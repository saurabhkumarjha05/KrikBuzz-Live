// Maps a validated match_info response to the normalized ProviderMatchDto.
// All provider-shape uncertainty is resolved here — downstream code only
// ever sees the DTO.

import type { MatchInfoData, ScorecardInning } from './schemas.js'
import type {
  ProviderBatsmanDto,
  ProviderBowlerDto,
  ProviderInningsDto,
  ProviderMatchDto,
  ProviderMatchStatus,
} from './types.js'

function str(v: unknown): string | null {
  return typeof v === 'string' && v.trim() !== '' ? v.trim() : null
}

function num(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v)
    return Number.isFinite(n) ? n : null
  }
  return null
}

/** First present numeric value among candidate keys of a loose record. */
function pickNum(record: Record<string, unknown> | null | undefined, keys: string[]): number | null {
  if (!record) return null
  for (const key of keys) {
    const v = num(record[key])
    if (v !== null) return v
  }
  return null
}

/** First present string among candidate keys of a loose record. */
function pickStr(record: Record<string, unknown> | null | undefined, keys: string[]): string | null {
  if (!record) return null
  for (const key of keys) {
    const v = str(record[key])
    if (v !== null) return v
  }
  return null
}

/**
 * Normalize the provider's free-text status into our enum. Provider strings
 * vary ("Match starts at 13:30", "Innings Break", "Match ends", ...), so we
 * match on stable keywords and fall back to UNKNOWN rather than guessing.
 */
export function normalizeProviderStatus(
  statusRaw: string | null,
  matchStarted: boolean,
  matchEnded: boolean,
): ProviderMatchStatus {
  if (matchEnded) return 'COMPLETED'
  const s = (statusRaw ?? '').toLowerCase()
  if (/ended|complete[sd]?|won by|won the|tie[sd]?|draw|no result|abandon/.test(s)) {
    return 'COMPLETED'
  }
  if (/not started|starts? at|scheduled|yet to start|upcoming/.test(s)) {
    return 'SCHEDULED'
  }
  if (
    matchStarted ||
    /live|innings|break|stumps|drinks|lunch|tea\b|day \d|session|progress/.test(s)
  ) {
    return 'LIVE'
  }
  return 'UNKNOWN'
}

/** Extract the two team names defensively from teamInfo / teams / name. */
function extractTeams(data: MatchInfoData): { teamA: string | null; teamB: string | null } {
  const info = data.teamInfo ?? []
  const names = info.map((t) => str(t?.name)).filter((n): n is string => n !== null)
  if (names.length >= 2) return { teamA: names[0]!, teamB: names[1]! }
  if (names.length === 1) return { teamA: names[0]!, teamB: null }

  // `teams` may be an array of names or an object map — handle both.
  if (Array.isArray(data.teams)) {
    const t = data.teams.map(str).filter((n): n is string => n !== null)
    if (t.length >= 2) return { teamA: t[0]!, teamB: t[1]! }
    if (t.length === 1) return { teamA: t[0]!, teamB: null }
  } else if (data.teams && typeof data.teams === 'object') {
    const values = Object.values(data.teams as Record<string, unknown>)
      .map(str)
      .filter((n): n is string => n !== null)
    if (values.length >= 2) return { teamA: values[0]!, teamB: values[1]! }
  }

  // Fall back to "Team A vs Team B" in the match name.
  const name = str(data.name)
  const vs = name?.split(/\s+vs\.?\s+/i)
  if (vs && vs.length === 2) {
    return { teamA: vs[0]!.trim() || null, teamB: vs[1]!.trim() || null }
  }
  return { teamA: null, teamB: null }
}

function mapBatting(entry: NonNullable<ScorecardInning['batting']>[number]): ProviderBatsmanDto {
  return {
    name: str(entry.batsman) ?? 'Unknown batter',
    dismissal: str(entry.dismissal) ?? str(entry['dismissal-text']),
    bowler: str(entry.bowler),
    runs: num(entry.r),
    balls: num(entry.b),
    fours: num(entry['4s']),
    sixes: num(entry['6s']),
    strikeRate: num(entry.sr),
  }
}

function mapBowling(entry: NonNullable<ScorecardInning['bowling']>[number]): ProviderBowlerDto {
  return {
    name: str(entry.bowler) ?? 'Unknown bowler',
    overs: str(entry.o) ?? (num(entry.o) !== null ? String(num(entry.o)) : null),
    maidens: num(entry.m),
    runs: num(entry.r),
    wickets: num(entry.w),
    noBalls: num(entry.nb),
    wides: num(entry.wd),
    economy: num(entry.eco),
  }
}

function mapInnings(inning: ScorecardInning, index: number): ProviderInningsDto {
  const totals = inning.totals ?? null
  const inningNum = num(inning.inning)
  return {
    inning: inningNum ?? index + 1,
    // Batting team is not a confirmed totals field; leave null rather than guess.
    battingTeam: null,
    runs: pickNum(totals, ['runs', 'totalRuns', 'total_runs', 'score', 'total']),
    wickets: pickNum(totals, ['wickets', 'wkts', 'totalWickets']),
    overs: pickStr(totals, ['overs', 'oversBowled', 'overs_bowled']),
    runRate: pickNum(totals, ['runRate', 'run_rate', 'crr', 'currentRunRate']),
    batting: (inning.batting ?? []).map(mapBatting),
    bowling: (inning.bowling ?? []).map(mapBowling),
  }
}

export function mapMatchInfoToDto(
  data: MatchInfoData,
  fetchedAt: Date,
): ProviderMatchDto {
  const statusRaw = str(data.status)
  const matchStarted = data.matchStarted === true
  const matchEnded = data.matchEnded === true
  const { teamA, teamB } = extractTeams(data)

  const innings = (data.scorecard ?? [])
    .map((inning, i) => mapInnings(inning, i))
    // Drop placeholder rows that carry no score information at all.
    .filter((i) => i.runs !== null || i.wickets !== null || i.overs !== null)

  return {
    providerMatchId: String(data.id),
    matchDate: str(data.date),
    name: str(data.name) ?? [teamA, teamB].filter(Boolean).join(' vs ') ?? 'Unknown match',
    matchType: str(data.matchType),
    status: normalizeProviderStatus(statusRaw, matchStarted, matchEnded),
    statusRaw,
    venue: str(data.venue),
    date: str(data.date),
    dateTimeGMT: str(data.dateTimeGMT),
    teamA,
    teamB,
    teamAScore: null,
    teamBScore: null,
    tossWinner: str(data.tossWinner),
    tossChoice: str(data.tossChoice),
    matchWinner: str(data.matchWinner),
    matchStarted,
    matchEnded,
    seriesId: num(data.series_id),
    innings,
    source: 'match_info',
    fetchedAt: fetchedAt.toISOString(),
  }
}
