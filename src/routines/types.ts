export type SupersetPartner = {
  name: string
  weight?: number
  imageUrls?: string[]
}

export type Exercise = {
  id: string
  name: string
  imageUrls?: string[]
  sets?: number
  reps?: number
  weight?: number
  /** Optional per-set weights (lbs), 0-indexed by set (e.g., [135, 155, 175]). */
  setWeights?: number[]
  timeSeconds?: number
  restSeconds?: number
  notes?: string
  supersetWith?: SupersetPartner
}

export type Routine = {
  id: string
  name: string
  exercises: Exercise[]
  createdAt: string
}
