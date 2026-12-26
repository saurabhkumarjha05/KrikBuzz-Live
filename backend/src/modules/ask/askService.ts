// Ask the Match — answers fan questions using ONLY persisted match data.
//
// Architecture:
//   1. classifyQuestion() maps the question to a deterministic intent.
//   2. Supported intents are answered by direct calculation from ball rows —
//      the LLM is never involved.
//   3. Clearly unsupported topics (predictions, unrelated questions,
//      unknown players, missing data) are refused deterministically.
//   4. Remaining match-related questions get a bounded factual context and
//      are answered by the Gemini provider, which is instructed to refuse
//      when the context lacks the fact.
//
// No SQL is ever built from user input; all queries are fixed-shape Prisma
// calls. The question text only ever reaches the provider inside <question>
// tags as untrusted data.

import type { Ball, Match, PrismaClient } from '../../generated/prisma/client.js'
import {
  BALLS_PER_OVER,
  ballTotalRuns,
  isLegalDelivery,
  type MatchScore,
} from '../scoring/engine.js'
import { scoreForMatch } from '../scoring/scoreService.js'
import { PredictionStatus } from '../../generated/prisma/enums.js'
import { AppError } from '../../utils/AppError.js'
import type { AskMatchProvider } from './askProvider.js'

export const CANT_ANSWER = "I can't answer that reliably from the available match data."
export const CANT_PREDICT =
  "I can't predict future outcomes or winners — I can only report what has already happened in this match."

export interface AskDeps {
  prisma: PrismaClient
  provider: AskMatchProvider | null
  log?: (msg: string) => void
}

// ---------------------------------------------------------------------------
// Intent classification (deterministic — no LLM)
// ---------------------------------------------------------------------------

type Intent =
  | { kind: 'overRuns'; over: number | null } // null → most recent completed over
  | { kind: 'recentBalls'; count: number }
  | { kind: 'runRate' }
  | { kind: 'oversProgress' }
  | { kind: 'score' }
  | { kind: 'matchInfo' }
  | { kind: 'leaderboard' }
  | { kind: 'playerStats' }
  | { kind: 'refusePrediction' }
  | { kind: 'refuseUnsupported' }
  | { kind: 'conversation' }
  | { kind: 'gemini' }

const OVER_RUNS_RE =
  /(?:runs?|scored|made|went for|conceded).{0,25}\bover\s+(\d{1,2})\b|\bover\s+(\d{1,2})\b.{0,25}(?:runs?|scored|made)|\b(?:last|previous|most recent|latest)\s+over\b/i

const RECENT_BALLS_RE =
  /\b(?:last|recent|latest)\s+(\d{1,2})?\s*(?:ball|balls|delivery|deliveries)s?\b|\bwhat happened (?:in the )?(?:last|recent)\b/i

const RUN_RATE_RE = /run[-\s]?rate|\bcrr\b|runs per over/i

const OVERS_PROGRESS_RE =
  /\bhow many overs\b|\bover(?:s)?\s+(?:bowled|completed|remaining|left|to go|so far|done)\b|\bcurrent over\b|\bwhich over\b/i

const SCORE_RE =
  /\bscore\b|\bruns?\b|\bwickets?\b|\bhow many\b.{0,20}\b(?:runs|wickets)\b|\btotal\b.{0,15}\bruns?\b/i

const MATCH_INFO_RE =
  /\bteams?\b|\bvenue\b|\bwhere\b.{0,25}\b(?:match|played|being played|is it)\b|\bstatus\b|\blive\b|\bscheduled\b|\bmatch between\b|\bwho(?:'s| is) playing\b/i

const LEADERBOARD_RE =
  /leaderboard|\bpoints\b|top\s+(?:fan|scorer|predictor|player|of the)\b|standings|prediction\s+(?:race|contest|leader|board)/i

const PREDICTION_RE =
  /\bwho will\b|\bwhich team will\b|\bwill\b.{0,30}\b(?:win|lose|defeat|victory|beat)\b|\b(?:predict|prediction|forecast|odds|chance|likely|expect)\w*\b.{0,45}\b(?:win|winner|lose|loss|defeat|victory|result|match|game|series)\b|\b(?:win|winner|lose|result).{0,45}\b(?:predict|prediction|forecast|odds|chance|likely|expect)\w*\b/i

// Cricket/match vocabulary — questions without ANY of these are treated as
// unrelated general knowledge and refused without calling the provider.
const MATCH_KEYWORDS_RE =
  /match|cricket|score|runs?|wickets?|overs?|balls?|batting|bowling|batter|bowler|striker|non.?striker|teams?|innings?|venue|leaderboard|predictions?|boundary|six(?:es)?|fours?|dot ball|catch|stump|run out|wide|no.?ball|bye|leg.?bye|game|playing|delivery|fans?|toss|follow|target|required|rate|milestone|century|fifty|duck|maiden/i

const PLAYER_STATS_RE =
  /\b(?:runs|wickets|century|fifty|half.?century|duck|scores?|strike rate|batting|bowling|average|economy)\b/i

// Casual conversation — greetings, thanks and small talk. Anchored patterns
// only match messages that are ENTIRELY conversational, so "hi, what's the
// score?" still resolves to the deterministic score intent.
const GREETING_RE =
  /^(?:hi+|h+ello+|hey+|hiya|howdy|yo|sup|hio|helo+|heyy+|greetings|good\s+(?:morning|afternoon|evening|day)|namaste|hola)\b[\s!.,?…]*$/i
const THANKS_RE =
  /^(?:thanks|thank\s+you|thx|ty|cheers|appreciated?|nice|awesome|great|wow|lol|bravo|well played)\b[\s!.,?…]*$/i
const SMALLTALK_RE =
  /\bhow are you\b|\bhow'?s it going\b|\bwhat'?s up\b|\bhow are things\b|\bhow do you do\b/i

/** Common capitalized words that are NOT player names. */
const NAME_STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'if', 'then', 'than', 'so', 'such',
  'what', 'when', 'where', 'which', 'who', 'whom', 'whose', 'why', 'how',
  'is', 'are', 'was', 'were', 'will', 'would', 'can', 'could', 'should',
  'do', 'does', 'did', 'has', 'have', 'had', 'be', 'been', 'being',
  'this', 'that', 'these', 'those', 'it', 'its', 'his', 'her', 'their',
  'our', 'your', 'my', 'we', 'you', 'they', 'he', 'she', 'i', 'me', 'us',
  'not', 'no', 'yes', 'in', 'on', 'at', 'for', 'of', 'to', 'from', 'by',
  'with', 'about', 'into', 'over', 'under', 'between', 'through', 'during',
  'before', 'after', 'above', 'below', 'up', 'down', 'out', 'off', 'again',
  'just', 'now', 'today', 'tonight', 'tomorrow', 'yesterday', 'currently',
  'current', 'last', 'latest', 'recent', 'previous', 'next', 'first',
  'second', 'third', 'new', 'good', 'great', 'big', 'small', 'high', 'low',
  'long', 'short', 'full', 'half', 'one', 'two', 'three', 'four', 'five',
  'six', 'seven', 'eight', 'nine', 'ten', 'many', 'much', 'more', 'most',
  'some', 'any', 'all', 'each', 'every', 'both', 'few', 'own', 'same',
  'very', 'too', 'also', 'only', 'even', 'still', 'yet', 'already',
  'please', 'tell', 'give', 'show', 'list', 'name', 'say', 'answer',
  'match', 'cricket', 'live', 'score', 'scores', 'scored', 'runs', 'run',
  'wickets', 'wicket', 'overs', 'over', 'balls', 'ball', 'batting',
  'bowling', 'batter', 'bowler', 'team', 'teams', 'innings', 'inning',
  'venue', 'status', 'leaderboard', 'prediction', 'predictions', 'points',
  'top', 'best', 'fan', 'fans', 'target', 'required', 'rate', 'game',
  'series', 'result', 'winner', 'win', 'lost', 'lose', 'winning',
  'krikbuzz', 'india', 'australia',
])

// Capitalized-word candidates that may be player/team names. The first word
// of the question is always the sentence opener and is skipped.
function extractNameCandidates(question: string): string[] {
  const matches = question.match(/\b[A-Z][a-zA-Z]{2,}(?:\s+[A-Z][a-zA-Z]{2,}){0,2}\b/g) ?? []
  return matches
    .map((raw) =>
      question.indexOf(raw) === 0 ? raw.split(/\s+/).slice(1).join(' ') : raw,
    )
    .filter((p) => p.length > 0)
}

function candidateWords(phrase: string): string[] {
  return phrase
    .split(/\s+/)
    .map((w) => w.toLowerCase().replace(/[^a-z]/g, ''))
    .filter((w) => w.length >= 3 && !NAME_STOPWORDS.has(w))
}

/** Significant lowercase parts of a stored name (initials dropped). */
function nameParts(name: string): string[] {
  return name
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((w) => w.length >= 3)
}

export function classifyQuestion(question: string): Intent {
  const q = question.trim()

  // Most specific intents first.
  const overMatch = q.match(OVER_RUNS_RE)
  if (overMatch) {
    const num = overMatch[1] ?? overMatch[2]
    return { kind: 'overRuns', over: num ? Number.parseInt(num, 10) : null }
  }

  const recentMatch = q.match(RECENT_BALLS_RE)
  if (recentMatch) {
    const n = recentMatch[1] ? Number.parseInt(recentMatch[1], 10) : 5
    return { kind: 'recentBalls', count: Math.min(Math.max(n, 1), 12) }
  }

  if (RUN_RATE_RE.test(q)) return { kind: 'runRate' }
  if (OVERS_PROGRESS_RE.test(q)) return { kind: 'oversProgress' }
  // Player-stat questions ("runs has Kohli scored") must not fall into the
  // generic score intent — they are resolved against stored batter/bowler
  // names or refused.
  if (PLAYER_STATS_RE.test(q) && extractNameCandidates(q).length > 0) {
    return { kind: 'playerStats' }
  }
  if (SCORE_RE.test(q)) return { kind: 'score' }
  if (MATCH_INFO_RE.test(q)) return { kind: 'matchInfo' }
  if (LEADERBOARD_RE.test(q)) return { kind: 'leaderboard' }
  if (PREDICTION_RE.test(q)) return { kind: 'refusePrediction' }
  if (GREETING_RE.test(q) || THANKS_RE.test(q) || SMALLTALK_RE.test(q)) {
    return { kind: 'conversation' }
  }
  if (!MATCH_KEYWORDS_RE.test(q)) return { kind: 'refuseUnsupported' }

  return { kind: 'gemini' }
}

// ---------------------------------------------------------------------------
// Deterministic answer builders — all math from persisted ball rows
// ---------------------------------------------------------------------------

interface BallRow extends Ball {}

function battingTeamName(match: Match, score: MatchScore, innings: number): string {
  const s = score.innings.find((i) => i.innings === innings)
  const side = s?.battingTeam ?? (innings % 2 === 1 ? 'teamOne' : 'teamTwo')
  return side === 'teamOne' ? match.teamOne : match.teamTwo
}

function formatInningsLine(match: Match, score: MatchScore, s: MatchScore['innings'][number]): string {
  const team = battingTeamName(match, score, s.innings)
  const state = s.isComplete ? 'complete' : 'in progress'
  return `innings ${s.innings} (${team}): ${s.runs}/${s.wickets} after ${s.oversDisplay} overs, ${state}`
}

function describeBall(ball: BallRow): string {
  const coord = `${ball.over + 1}.${ball.ballInOver}`
  if (ball.wickets > 0) return `${coord}: WICKET${ball.runs + ball.extras > 0 ? ` (${ball.runs + ball.extras} run${ball.runs + ball.extras === 1 ? '' : 's'} also scored)` : ''}`
  const parts: string[] = []
  if (ball.deliveryKind !== 'NORMAL') {
    parts.push(ball.deliveryKind.toLowerCase().replace('_', '-'))
  }
  if (ball.extras > 0 && ball.deliveryKind === 'NORMAL') {
    // byes / leg-byes surface as extras on legal deliveries
    parts.push(`${ball.extras} extra${ball.extras === 1 ? '' : 's'}`)
  } else if (ball.extras > 0) {
    parts.push(`${ball.extras} extra run${ball.extras === 1 ? '' : 's'}`)
  }
  const total = ball.runs + ball.extras
  if (ball.runs > 0) parts.push(`${ball.runs} run${ball.runs === 1 ? '' : 's'} off the bat`)
  if (total === 0 && parts.length === 0) parts.push('dot ball')
  return `${coord}: ${parts.join(', ') || 'dot ball'}`
}

function overRunsAnswer(
  match: Match,
  score: MatchScore,
  balls: BallRow[],
  over: number | null,
): string {
  const current = score.current
  if (!current || current.legalBalls === 0) {
    return 'No deliveries have been bowled yet in this match.'
  }

  const inInnings = balls.filter((b) => b.innings === score.currentInnings)
  const byOver = new Map<number, BallRow[]>()
  for (const b of inInnings) {
    const arr = byOver.get(b.over) ?? []
    arr.push(b)
    byOver.set(b.over, arr)
  }
  const overs = [...byOver.keys()].sort((a, b) => a - b)

  let targetOver: number
  if (over !== null) {
    // `over` arrives 1-based from the question.
    const idx = over - 1
    if (!byOver.has(idx)) {
      return `There is no data for over ${over} in innings ${score.currentInnings}.`
    }
    targetOver = idx
  } else {
    // Most recent over with 6 legal balls; fall back to latest over bowled.
    const completed = [...overs].reverse().find((o) => {
      const legal = (byOver.get(o) ?? []).filter((b) => isLegalDelivery(b.deliveryKind)).length
      return legal >= BALLS_PER_OVER || current.isComplete
    })
    targetOver = completed ?? overs[overs.length - 1]
  }

  const deliveries = byOver.get(targetOver) ?? []
  const runs = deliveries.reduce((s, b) => s + ballTotalRuns(b), 0)
  const wickets = deliveries.reduce((s, b) => s + b.wickets, 0)
  const legal = deliveries.filter((b) => isLegalDelivery(b.deliveryKind)).length
  const inProgress = legal < BALLS_PER_OVER && !current.isComplete

  const label = inProgress ? 'is in progress' : 'produced'
  const wicketTxt = wickets > 0 ? ` and ${wickets} wicket${wickets === 1 ? '' : 's'}` : ''
  return `Over ${targetOver + 1} of innings ${score.currentInnings} ${label} ${runs} run${runs === 1 ? '' : 's'}${wicketTxt} from ${legal} legal ball${legal === 1 ? '' : 's'}.`
}

function recentBallsAnswer(score: MatchScore, balls: BallRow[], count: number): string {
  // Balls are seq-ordered — the tail is always the most recent deliveries,
  // across innings boundaries.
  const recent = balls.slice(-count).reverse()
  if (recent.length === 0) {
    return score.current && score.current.legalBalls === 0
      ? 'No deliveries have been bowled yet in this match.'
      : CANT_ANSWER
  }
  const lines = recent.map(describeBall)
  const inn = recent[recent.length - 1].innings
  return `Latest deliveries (innings ${inn}): ${lines.join('; ')}.`
}

async function topLeaderboard(
  prisma: PrismaClient,
  matchId: string,
  take = 5,
): Promise<{ name: string; points: number; settled: number }[]> {
  const grouped = await prisma.prediction.groupBy({
    by: ['userId'],
    where: { matchId, status: PredictionStatus.SETTLED },
    _sum: { points: true },
    _count: { _all: true },
  })
  if (grouped.length === 0) return []
  const users = await prisma.user.findMany({
    where: { id: { in: grouped.map((g) => g.userId) } },
    select: { id: true, name: true },
  })
  const nameById = new Map(users.map((u) => [u.id, u.name]))
  return grouped
    .map((g) => ({
      name: nameById.get(g.userId) ?? 'Fan',
      points: g._sum.points ?? 0,
      settled: g._count._all,
    }))
    .sort((a, b) => b.points - a.points || b.settled - a.settled || a.name.localeCompare(b.name))
    .slice(0, take)
}

// ---------------------------------------------------------------------------
// Bounded factual context for the Gemini path
// ---------------------------------------------------------------------------

async function buildMatchContext(
  prisma: PrismaClient,
  match: Match,
  score: MatchScore,
  currentInningsBalls: BallRow[],
  recentBalls: BallRow[],
) {
  const current = score.current

  // Per-batter run totals for the current innings (top 5).
  const byBatter = new Map<string, number>()
  for (const b of currentInningsBalls) {
    byBatter.set(b.batter, (byBatter.get(b.batter) ?? 0) + ballTotalRuns(b))
  }
  const topBatters = [...byBatter.entries()]
    .map(([name, runs]) => ({ name, runs }))
    .sort((a, b) => b.runs - a.runs)
    .slice(0, 12)

  return {
    match: {
      teamOne: match.teamOne,
      teamTwo: match.teamTwo,
      venue: match.venue,
      status: match.status,
      oversPerInnings: match.oversPerInnings,
      currentInnings: score.currentInnings,
    },
    // Bounded context: the perpetual demo match accumulates unbounded
    // innings — only the most recent ones are included.
    innings: score.innings.slice(-6).map((s) => ({
      innings: s.innings,
      battingTeam: battingTeamName(match, score, s.innings),
      runs: s.runs,
      wickets: s.wickets,
      overs: s.oversDisplay,
      runRate: Number(s.runRate.toFixed(2)),
      legalBalls: s.legalBalls,
      isComplete: s.isComplete,
      target: s.target,
    })),
    currentInningsBatting: current
      ? {
          team: battingTeamName(match, score, current.innings),
          runs: current.runs,
          wickets: current.wickets,
          overs: current.oversDisplay,
          runRate: Number(current.runRate.toFixed(2)),
        }
      : null,
    topBattersCurrentInnings: topBatters,
    recentDeliveries: recentBalls.slice(-10).map((b) => ({
      innings: b.innings,
      over: b.over + 1,
      ballInOver: b.ballInOver,
      batter: b.batter,
      bowler: b.bowler,
      runs: b.runs,
      extras: b.extras,
      totalRuns: ballTotalRuns(b),
      wickets: b.wickets,
      deliveryKind: b.deliveryKind,
    })),
    predictionLeaderboardTop: await topLeaderboard(prisma, match.id, 3),
  }
}

// ---------------------------------------------------------------------------
// Unknown-player guard — refuses player questions about names that appear
// nowhere in the persisted data (prevents the model from guessing).
// ---------------------------------------------------------------------------

function findUnknownPlayerMention(question: string, knownNames: string[]): boolean {
  if (!PLAYER_STATS_RE.test(question)) return false

  const known = knownNames.map((n) => n.toLowerCase())
  for (const phrase of extractNameCandidates(question)) {
    const words = candidateWords(phrase)
    if (words.length === 0) continue
    // A candidate is "known" when ANY of its words matches a stored name
    // (e.g. "Virat Kohli" matches "V. Kohli" via the surname). It is unknown
    // only when none of its words appear in the data.
    const found = words.some((w) => known.some((n) => n.includes(w)))
    if (!found) return true
  }
  return false
}

/**
 * Resolve a capitalized name in the question to a stored batter or bowler.
 * Matches on significant name parts (initials ignored), so "Virat Kohli"
 * resolves to stored "V. Kohli". Returns null when nothing matches.
 */
function matchKnownPlayer(
  question: string,
  batters: string[],
  bowlers: string[],
): { name: string; kind: 'batter' | 'bowler' } | null {
  const candidates = extractNameCandidates(question).flatMap((p) =>
    candidateWords(p).map((w) => ({ phrase: p, word: w })),
  )
  for (const { word } of candidates) {
    const batter = batters.find((b) => nameParts(b).includes(word))
    if (batter) return { name: batter, kind: 'batter' }
    const bowler = bowlers.find((b) => nameParts(b).includes(word))
    if (bowler) return { name: bowler, kind: 'bowler' }
  }
  return null
}

// ---------------------------------------------------------------------------
// Conversational fallbacks — honest canned replies used when no AI provider
// is reachable. They never pretend to be AI-generated analysis; they simply
// greet back and point the fan at the deterministic facts that always work.
// ---------------------------------------------------------------------------

export function conversationalFallback(question: string): string {
  const q = question.trim()
  if (THANKS_RE.test(q)) {
    return "You're welcome! Glad I could help — ask me anything about the live match."
  }
  if (GREETING_RE.test(q)) {
    return 'Hello! I am your match assistant — ask me about the live score, overs, wickets or any moment from this match.'
  }
  if (SMALLTALK_RE.test(q)) {
    return "I'm doing well, thanks for asking! Ready when you are — want the latest score or a key moment from the match?"
  }
  return 'Happy to chat! For live cricket facts, just ask about the score, overs or any moment from this match.'
}

/** Graceful degradation for analysis questions when every AI provider is down. */
function analysisUnavailableAnswer(match: Match, score: MatchScore): string {
  const current = score.current
  const state = current
    ? `${battingTeamName(match, score, current.innings)} are ${current.runs}/${current.wickets} after ${current.oversDisplay} overs.`
    : 'No deliveries have been bowled yet.'
  return `My deeper match-analysis assistant is unreachable right now, but the latest recorded state is: ${state} For anything specific — score, overs, last balls — just ask directly.`
}

// ---------------------------------------------------------------------------
// Orchestration
// ---------------------------------------------------------------------------

export async function answerMatchQuestion(
  matchId: string,
  question: string,
  deps: AskDeps,
): Promise<{ answer: string }> {
  const { prisma, provider } = deps
  const log = deps.log ?? (() => {})

  const match = await prisma.match.findUnique({ where: { id: matchId } })
  if (!match) {
    throw new AppError(404, 'MATCH_NOT_FOUND', 'Match not found')
  }

  const oversPerInnings = match.oversPerInnings ?? 20
  const intent = classifyQuestion(question)

  // Intents that need no ball data at all — answered before any ball query.
  switch (intent.kind) {
    case 'refusePrediction':
      return { answer: CANT_PREDICT }
    case 'refuseUnsupported':
      return { answer: CANT_ANSWER }
    case 'leaderboard': {
      const top = await topLeaderboard(prisma, match.id, 5)
      if (top.length === 0) {
        return { answer: 'The prediction leaderboard is empty — no settled predictions yet.' }
      }
      const lines = top.map((e, i) => `${i + 1}. ${e.name} — ${e.points} pts (${e.settled} settled)`).join('; ')
      return { answer: `Prediction leaderboard: ${lines}.` }
    }
    case 'conversation': {
      // Casual chat needs no ball data — a light match summary is enough
      // context for the provider to reply naturally.
      if (!provider) {
        return { answer: conversationalFallback(question) }
      }
      try {
        const answer = await provider.answer(question, {
          match: {
            teamOne: match.teamOne,
            teamTwo: match.teamTwo,
            venue: match.venue,
            status: match.status,
          },
          note: 'The fan sent a greeting or casual message, not a cricket fact question — reply briefly and naturally.',
        })
        return { answer }
      } catch (err) {
        log(`ask provider failed for match ${matchId}: ${err instanceof Error ? err.message : String(err)}`)
        return { answer: conversationalFallback(question) }
      }
    }
  }

  // Everything below needs the derived score — cached by ball-tail
  // (maxSeq, count), so repeat questions cost one index probe, not a scan.
  const score = await scoreForMatch(match, prisma)

  // Balls are only fetched for the scope each intent actually needs —
  // never the match's entire (perpetual, ever-growing) history.
  const currentInningsBalls = () =>
    prisma.ball.findMany({
      where: { matchId, innings: score.currentInnings },
      orderBy: { seq: 'asc' },
    }) as Promise<BallRow[]>

  const recentBalls = (take: number) =>
    prisma
      .ball.findMany({
        where: { matchId },
        orderBy: { seq: 'desc' },
        take,
      })
      .then((rows) => rows.reverse() as BallRow[])

  // Distinct batter/bowler names across the whole match — bounded by squad
  // size, used for player-name resolution and the unknown-player guard.
  const allPlayerNames = async (): Promise<{ batters: string[]; bowlers: string[] }> => {
    const [batterRows, bowlerRows] = await Promise.all([
      prisma.ball.findMany({
        where: { matchId },
        select: { batter: true },
        distinct: ['batter'],
      }),
      prisma.ball.findMany({
        where: { matchId },
        select: { bowler: true },
        distinct: ['bowler'],
      }),
    ])
    return {
      batters: batterRows.map((r) => r.batter),
      bowlers: bowlerRows.map((r) => r.bowler),
    }
  }

  switch (intent.kind) {

    case 'score': {
      const current = score.current
      if (!current) return { answer: CANT_ANSWER }
      const team = battingTeamName(match, score, current.innings)
      let answer = `${team} are ${current.runs}/${current.wickets} after ${current.oversDisplay} overs (run rate ${current.runRate.toFixed(2)}).`
      if (current.target !== null) {
        answer += ` Target: ${current.target}.`
      }
      // Cap history — the perpetual demo match accumulates unbounded
      // innings, so only the most recent completed ones are listed.
      const completed = score.innings
        .filter((s) => s.isComplete && s.innings !== current.innings)
        .slice(-4)
      if (completed.length > 0) {
        answer += ` ${completed.map((s) => formatInningsLine(match, score, s)).join('. ')}.`
      }
      return { answer }
    }

    case 'oversProgress': {
      const current = score.current
      if (!current) return { answer: CANT_ANSWER }
      const team = battingTeamName(match, score, current.innings)
      if (current.isComplete) {
        return {
          answer: `Innings ${current.innings} (${team}) is complete: ${current.runs}/${current.wickets} from ${current.legalBalls} legal balls.`,
        }
      }
      const remaining = oversPerInnings * BALLS_PER_OVER - current.legalBalls
      return {
        answer: `${current.oversDisplay} overs (${current.legalBalls} legal balls) bowled in innings ${current.innings} by ${team}. ${Math.ceil(remaining / BALLS_PER_OVER)} over${Math.ceil(remaining / BALLS_PER_OVER) === 1 ? '' : 's'} remaining.`,
      }
    }

    case 'runRate': {
      const current = score.current
      if (!current || current.legalBalls === 0) {
        return { answer: 'No legal deliveries have been bowled yet, so there is no run rate.' }
      }
      return {
        answer: `The current run rate is ${current.runRate.toFixed(2)} — ${current.runs} runs from ${current.legalBalls} legal balls in innings ${current.innings}.`,
      }
    }

    case 'overRuns': {
      const balls = await currentInningsBalls()
      return { answer: overRunsAnswer(match, score, balls, intent.over) }
    }

    case 'recentBalls': {
      // count is clamped to ≤12 by the classifier — one bounded tail query.
      const balls = await recentBalls(12)
      return { answer: recentBallsAnswer(score, balls, intent.count) }
    }

    case 'matchInfo': {
      const bits = [
        `${match.teamOne} vs ${match.teamTwo}`,
        match.venue ? `at ${match.venue}` : null,
        `status ${match.status.toLowerCase()}`,
        `${match.oversPerInnings ?? oversPerInnings} overs per innings`,
        `innings ${score.currentInnings} in progress`,
      ].filter(Boolean)
      return { answer: `${bits.join(', ')}.` }
    }

    case 'playerStats': {
      const [{ batters, bowlers }, balls] = await Promise.all([
        allPlayerNames(),
        currentInningsBalls(),
      ])
      const player = matchKnownPlayer(question, batters, bowlers)

      // Team-name questions ("runs has India scored") resolve to that
      // team's innings line rather than a player stat.
      const teamHit = [match.teamOne, match.teamTwo].find((t) =>
        extractNameCandidates(question).some((p) =>
          candidateWords(p).some((w) => nameParts(t).includes(w)),
        ),
      )

      if (!player) {
        if (teamHit) {
          const s = score.innings.find(
            (i) => battingTeamName(match, score, i.innings) === teamHit,
          )
          if (s) return { answer: formatInningsLine(match, score, s) + '.' }
        }
        return { answer: CANT_ANSWER }
      }

      const inCurrent = balls.filter((b) => b.innings === score.currentInnings)
      if (player.kind === 'batter') {
        const mine = inCurrent.filter((b) => b.batter === player.name)
        const runs = mine.reduce((s, b) => s + ballTotalRuns(b), 0)
        const ballsFaced = mine.length
        return {
          answer: `${player.name} has scored ${runs} run${runs === 1 ? '' : 's'} off ${ballsFaced} ball${ballsFaced === 1 ? '' : 's'} in innings ${score.currentInnings}.`,
        }
      }
      const mine = inCurrent.filter((b) => b.bowler === player.name)
      const wkts = mine.reduce((s, b) => s + b.wickets, 0)
      return {
        answer: `${player.name} has taken ${wkts} wicket${wkts === 1 ? '' : 's'} in innings ${score.currentInnings}.`,
      }
    }

    case 'gemini': {
      if (!provider) {
        return { answer: analysisUnavailableAnswer(match, score) }
      }
      // Bounded fetches only: current-innings balls (batter stats + context),
      // the last 12 deliveries (recentDeliveries context) and the distinct
      // player-name set (unknown-player guard) — never the full history.
      const [{ batters, bowlers }, currentBalls, tail] = await Promise.all([
        allPlayerNames(),
        currentInningsBalls(),
        recentBalls(12),
      ])
      const knownNames = [...batters, ...bowlers, match.teamOne, match.teamTwo]
      if (findUnknownPlayerMention(question, knownNames)) {
        return { answer: CANT_ANSWER }
      }

      const context = await buildMatchContext(prisma, match, score, currentBalls, tail)
      try {
        const answer = await provider.answer(question, context)
        return { answer }
      } catch (err) {
        log(`ask provider failed for match ${matchId}: ${err instanceof Error ? err.message : String(err)}`)
        return { answer: analysisUnavailableAnswer(match, score) }
      }
    }
  }
}
