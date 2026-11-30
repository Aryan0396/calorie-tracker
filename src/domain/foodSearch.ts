import type { FoodRecord } from './models'

interface SearchDocument {
  normalizedName: string
  primaryTokens: string[]
  allTokens: string[]
}

interface SearchMatch {
  food: FoodRecord
  index: number
  tier: number
  matchedTerms: number
  primaryMatches: number
  matchStrength: number
}

const searchDocuments = new WeakMap<FoodRecord, SearchDocument>()

function normalize(value: string): string {
  return value
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

function getSearchDocument(food: FoodRecord): SearchDocument {
  const cached = searchDocuments.get(food)
  if (cached) return cached

  const normalizedName = normalize(food.name)
  const primaryText = normalize(`${food.name} ${food.brand ?? ''}`)
  const allText = normalize(`${primaryText} ${food.description ?? ''} ${food.source}`)
  const document = {
    normalizedName,
    primaryTokens: primaryText ? primaryText.split(' ') : [],
    allTokens: allText ? allText.split(' ') : [],
  }
  searchDocuments.set(food, document)
  return document
}

function termStrength(term: string, tokens: string[]): number {
  let best = 0
  for (const token of tokens) {
    if (token === term) return 3
    if (token.startsWith(term)) best = Math.max(best, 2)
    else if (token.includes(term)) best = Math.max(best, 1)
  }
  return best
}

function createMatch(
  food: FoodRecord,
  index: number,
  query: string,
  queryTerms: string[],
): SearchMatch | undefined {
  const document = getSearchDocument(food)
  if (document.normalizedName === query) {
    return {
      food,
      index,
      tier: 0,
      matchedTerms: queryTerms.length,
      primaryMatches: queryTerms.length,
      matchStrength: queryTerms.length * 3,
    }
  }

  let matchedTerms = 0
  let primaryMatches = 0
  let matchStrength = 0

  for (const term of queryTerms) {
    const primaryStrength = termStrength(term, document.primaryTokens)
    const strength = primaryStrength || termStrength(term, document.allTokens)
    if (strength > 0) matchedTerms += 1
    if (primaryStrength > 0) primaryMatches += 1
    matchStrength += strength
  }

  const minimumTerms = queryTerms.length === 1
    ? 1
    : Math.max(2, Math.ceil(queryTerms.length / 2))
  if (matchedTerms < minimumTerms) return undefined
  if (matchedTerms < queryTerms.length) {
    const anchorTerm = queryTerms.reduce((longest, term) => (
      term.length > longest.length ? term : longest
    ))
    if (termStrength(anchorTerm, document.primaryTokens) === 0) return undefined
  }

  const tier = matchedTerms === queryTerms.length
    ? primaryMatches === queryTerms.length ? 1 : 2
    : 3
  return { food, index, tier, matchedTerms, primaryMatches, matchStrength }
}

export function searchFoods(
  foods: FoodRecord[],
  queryText: string,
  category = '',
): FoodRecord[] {
  const query = normalize(queryText)
  const queryTerms = query ? query.split(' ') : []

  if (queryTerms.length === 0) {
    return foods
      .filter((food) => !category || food.category === category)
      .map((food, index) => ({ food, index }))
      .sort((left, right) => (
        left.food.name.localeCompare(right.food.name)
        || left.index - right.index
      ))
      .map(({ food }) => food)
  }

  const matches: SearchMatch[] = []
  foods.forEach((food, index) => {
    if (category && food.category !== category) return
    const match = createMatch(food, index, query, queryTerms)
    if (match) matches.push(match)
  })

  matches.sort((left, right) => (
    left.tier - right.tier
    || right.matchedTerms - left.matchedTerms
    || right.primaryMatches - left.primaryMatches
    || right.matchStrength - left.matchStrength
    || left.food.name.localeCompare(right.food.name)
    || left.index - right.index
  ))
  return matches.map(({ food }) => food)
}
