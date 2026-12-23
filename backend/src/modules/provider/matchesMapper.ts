// Maps a validated GET /matches entry to the normalized ProviderMatchDto.
// This is the broad discovery source: metadata (venue, date, teams, toss
// absent) plus structured per-innings score summaries (score[].{r,w,o,inning}).
// `o` is overs — never interpreted as deliveries.

import type { MatchesEntry, MatchesScoreEntry } from './schemas.js'
import type { ProviderInningsDto, ProviderMatchDto } from './types.js'
import { normalizeProviderStatus } from './matchInfoMapper.js'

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

function oversString(v: unknown): string | null {
  if (typeof v === 'string' && v.trim() !== '') return v.trim()
  const n = num(v)
  return n === null ? null : String(n)
}

function extractTeams(entry: MatchesEntry): { teamA: string | null; teamB: string | null } {
  const info = entry.teamInfo ?? []
  const names = info.map((t) => str(t?.name)).filter((n): n is string => n !== null)
  if (names.length >= 2) return { teamA: names[0]!, teamB: names[1]! }
  if (names.length === 1) return { teamA: names[0]!, teamB: null }

  const teams = (entry.teams ?? []).map(str).filter((n): n is string => n !== null)
  if (teams.length >= 2) return { teamA: teams[0]!, teamB: teams[1]! }
  if (teams.length === 1) return { teamA: teams[0]!, teamB: null }

  const name = str(entry.name)
  const vs = name?.split(/\s+vs\.?\s+/i)
  if (vs && vs.length === 2) {
    return { teamA: vs[0]!.trim() || null, teamB: vs[1]!.trim() || null }
  }
  return { teamA: null, teamB: null }
}

function mapScoreEntry(entry: MatchesScoreEntry, index: number): ProviderInningsDto {
  const inningNum = num(entry.inning)
  return {
    inning: inningNum ?? index + 1,
    battingTeam: null, // score[] does not identify the batting side
    runs: num(entry.r),
    wickets: num(entry.w),
    overs: oversString(entry.o),
    runRate: null,
  }
}

export function mapMatchesEntryToDto(
  entry: MatchesEntry,
  fetchedAt: Date,
): ProviderMatchDto {
  const statusRaw = str(entry.status)
  const matchStarted = entry.matchStarted === true
  const matchEnded = entry.matchEnded === true
  const { teamA, teamB } = extractTeams(entry)
  const dateTimeGMT = str(entry.dateTimeGMT)
  const date = str(entry.date) ?? (dateTimeGMT ? dateTimeGMT.slice(0, 10) : null)

  const innings = (entry.score ?? [])
    .map((s, i) => mapScoreEntry(s, i))
    .filter((i) => i.runs !== null || i.wickets !== null || i.overs !== null)

  return {
    providerMatchId: String(entry.id),
    matchDate: date,
    name: str(entry.name) ?? [teamA, teamB].filter(Boolean).join(' vs ') ?? 'Unknown match',
    matchType: str(entry.matchType),
    status: normalizeProviderStatus(statusRaw, matchStarted, matchEnded),
    statusRaw,
    venue: str(entry.venue),
    date,
    dateTimeGMT,
    teamA,
    teamB,
    teamAScore: null,
    teamBScore: null,
    tossWinner: null,
    tossChoice: null,
    matchWinner: null,
    matchStarted,
    matchEnded,
    seriesId: null,
    innings,
    source: 'matches',
    fetchedAt: fetchedAt.toISOString(),
  }
}
