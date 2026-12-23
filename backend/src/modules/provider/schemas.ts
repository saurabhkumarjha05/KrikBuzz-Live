// Zod schemas for CricketData (cricapi.com) responses.
//
// IMPORTANT: schemas are written ONLY against confirmed response samples.
// Fields the provider may omit are `.nullish()`; nested stat blocks that are
// not needed for the normalized DTO are captured as loose records so the
// snapshot payload preserves them without us guessing their exact shape.
// match_scorecard is intentionally NOT implemented — no confirmed response
// sample exists yet. match_info already embeds the scorecard, so it covers
// detailed innings data for live matches.

import { z } from 'zod'

const nullableString = z.string().nullish()
const nullableNumber = z.number().nullish()
const nullableBoolean = z.boolean().nullish()

// Loose record for provider stat blocks we persist but don't yet map
// (catching, extras detail).
const statBlock = z.record(z.string(), z.unknown()).nullish()

// Confirmed match_info player-stat fields (batting: batsman, dismissal,
// bowler, catcher, dismissal-text, r, b, 4s, 6s, sr; bowling: bowler, o, m,
// r, w, nb, wd, eco). All optional — the provider omits fields freely.
const battingEntrySchema = z
  .object({
    batsman: nullableString,
    dismissal: nullableString,
    'dismissal-text': nullableString,
    bowler: nullableString,
    catcher: nullableString,
    r: z.union([z.number(), z.string()]).nullish(),
    b: z.union([z.number(), z.string()]).nullish(),
    '4s': z.union([z.number(), z.string()]).nullish(),
    '6s': z.union([z.number(), z.string()]).nullish(),
    sr: z.union([z.number(), z.string()]).nullish(),
  })
  .passthrough()

const bowlingEntrySchema = z
  .object({
    bowler: nullableString,
    o: z.union([z.number(), z.string()]).nullish(),
    m: z.union([z.number(), z.string()]).nullish(),
    r: z.union([z.number(), z.string()]).nullish(),
    w: z.union([z.number(), z.string()]).nullish(),
    nb: z.union([z.number(), z.string()]).nullish(),
    wd: z.union([z.number(), z.string()]).nullish(),
    eco: z.union([z.number(), z.string()]).nullish(),
  })
  .passthrough()

// Innings totals: field names for runs/wickets/overs are not fully
// confirmed, so `totals` stays a loose record — the mapper extracts known
// keys defensively (returning null when absent).
const scorecardInningSchema = z
  .object({
    inning: z.union([z.number(), z.string()]).nullish(),
    batting: z.array(battingEntrySchema).nullish(),
    bowling: z.array(bowlingEntrySchema).nullish(),
    catching: z.array(statBlock).nullish(),
    extras: z.array(statBlock).nullish(),
    totals: z.record(z.string(), z.unknown()).nullish(),
  })
  .passthrough()

// `teams` shape is provider-defined and may vary (object map or array);
// captured loosely — team names are derived defensively in the mapper.
const teamsSchema = z.unknown().optional()

const teamInfoEntrySchema = z
  .object({
    name: nullableString,
    short: nullableString,
    // Additional provider fields (logo etc.) pass through untouched.
  })
  .passthrough()

export const matchInfoDataSchema = z
  .object({
    id: z.union([z.string(), z.number()]),
    name: nullableString,
    matchType: nullableString,
    status: nullableString,
    venue: nullableString,
    date: nullableString,
    dateTimeGMT: nullableString,
    teams: teamsSchema,
    teamInfo: z.array(teamInfoEntrySchema).nullish(),
    score: z.unknown().optional(),
    tossWinner: nullableString,
    tossChoice: nullableString,
    matchWinner: nullableString,
    series_id: nullableNumber,
    matchStarted: nullableBoolean,
    matchEnded: nullableBoolean,
    scorecard: z.array(scorecardInningSchema).nullish(),
  })
  .passthrough()

export const matchInfoResponseSchema = z
  .object({
    data: matchInfoDataSchema,
    status: z.unknown().optional(),
    info: z.record(z.string(), z.unknown()).nullish(),
  })
  .passthrough()

export type MatchInfoResponse = z.infer<typeof matchInfoResponseSchema>
export type MatchInfoData = z.infer<typeof matchInfoDataSchema>
export type ScorecardInning = z.infer<typeof scorecardInningSchema>

// ---------------------------------------------------------------------------
// GET /cricScore — match discovery/listing.
// Confirmed fields: data[] of { id, dateTimeGMT, matchType, status, ms, t1,
// t2, t1s, t2s, t1img?, t2img?, series? }. `ms` observed values: 'fixture',
// 'result' — other values possible, mapped defensively. t1s/t2s are raw
// score STRINGS, kept verbatim (never parsed into structured innings).
// ---------------------------------------------------------------------------

const cricScoreMatchSchema = z
  .object({
    id: z.union([z.string(), z.number()]),
    dateTimeGMT: nullableString,
    matchType: nullableString,
    status: nullableString,
    ms: nullableString,
    t1: nullableString,
    t2: nullableString,
    t1s: nullableString,
    t2s: nullableString,
    t1img: nullableString,
    t2img: nullableString,
    series: nullableString,
  })
  .passthrough()

export const cricScoreResponseSchema = z
  .object({
    data: z.array(cricScoreMatchSchema).nullish(),
    status: z.unknown().optional(),
    info: z.record(z.string(), z.unknown()).nullish(),
  })
  .passthrough()

export type CricScoreResponse = z.infer<typeof cricScoreResponseSchema>
export type CricScoreMatch = z.infer<typeof cricScoreMatchSchema>

// ---------------------------------------------------------------------------
// GET /matches — broader match discovery + metadata.
// Confirmed fields: data[] of { id, name, matchType, status, venue, date,
// dateTimeGMT, teams[], teamInfo[{name,shortname,img}], score[{r,w,o,inning}],
// matchStarted, matchEnded, bbbEnabled, fantasyEnabled, hasSquad }.
// `score[].o` is overs (not deliveries); score arrays vary in length and may
// be absent entirely. Dates may be missing; matchType may be empty.
// ---------------------------------------------------------------------------

const matchesScoreEntrySchema = z
  .object({
    r: z.union([z.number(), z.string()]).nullish(),
    w: z.union([z.number(), z.string()]).nullish(),
    o: z.union([z.number(), z.string()]).nullish(),
    inning: z.union([z.number(), z.string()]).nullish(),
  })
  .passthrough()

const matchesTeamInfoSchema = z
  .object({
    name: nullableString,
    shortname: nullableString,
    img: nullableString,
  })
  .passthrough()

const matchesEntrySchema = z
  .object({
    id: z.union([z.string(), z.number()]),
    name: nullableString,
    matchType: nullableString,
    status: nullableString,
    venue: nullableString,
    date: nullableString,
    dateTimeGMT: nullableString,
    teams: z.array(z.string()).nullish(),
    teamInfo: z.array(matchesTeamInfoSchema).nullish(),
    score: z.array(matchesScoreEntrySchema).nullish(),
    matchStarted: nullableBoolean,
    matchEnded: nullableBoolean,
    bbbEnabled: nullableBoolean,
    fantasyEnabled: nullableBoolean,
    hasSquad: nullableBoolean,
  })
  .passthrough()

export const matchesResponseSchema = z
  .object({
    data: z.array(matchesEntrySchema).nullish(),
    status: z.unknown().optional(),
    info: z.record(z.string(), z.unknown()).nullish(),
  })
  .passthrough()

export type MatchesResponse = z.infer<typeof matchesResponseSchema>
export type MatchesEntry = z.infer<typeof matchesEntrySchema>
export type MatchesScoreEntry = z.infer<typeof matchesScoreEntrySchema>
