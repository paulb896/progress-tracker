import type { Routine } from './types'
import { makeId } from './id'
import { findExercisePreset, type MuscleGroup } from '../exercises/presets'

export type WorkoutTemplate = {
  id: string
  name: string
  tagline: string
  durationMins: number
  muscles: MuscleGroup[]
  exercises: Array<{
    name: string
    sets: number
    reps?: number
    weight?: number
    timeSeconds?: number
    notes?: string
  }>
}

export const WORKOUT_TEMPLATES: WorkoutTemplate[] = [
  {
    id: 'tpl-push',
    name: 'Push Day (Chest, Shoulders & Triceps)',
    tagline: 'Balanced upper-body pressing for strength & hypertrophy',
    durationMins: 45,
    muscles: ['Chest', 'Shoulders', 'Triceps'],
    exercises: [
      { name: 'Bench Press', sets: 4, reps: 8, weight: 135, notes: 'Controlled eccentric, pause lightly on chest' },
      { name: 'Incline Dumbbell Press', sets: 3, reps: 10, weight: 50 },
      { name: 'Shoulder press dumbbell', sets: 3, reps: 10, weight: 40 },
      { name: 'Lateral raise dumbbell', sets: 3, reps: 15, weight: 15 },
      { name: 'Rope Tricep Pushdown', sets: 3, reps: 12, weight: 45 },
    ],
  },
  {
    id: 'tpl-pull',
    name: 'Pull Day (Back, Rear Delts & Biceps)',
    tagline: 'Vertical & horizontal pulling with arm finishers',
    durationMins: 45,
    muscles: ['Back', 'Shoulders', 'Biceps'],
    exercises: [
      { name: 'Pull-Ups', sets: 3, reps: 8 },
      { name: 'Barbell Row', sets: 4, reps: 8, weight: 135 },
      { name: 'Lat pull down', sets: 3, reps: 10, weight: 110 },
      { name: 'Face pull', sets: 3, reps: 15, weight: 40, notes: 'Pull toward forehead and externally rotate' },
      { name: 'EZ-Bar Curl', sets: 3, reps: 12, weight: 65 },
    ],
  },
  {
    id: 'tpl-legs',
    name: 'Leg Day (Quads, Hamstrings & Glutes)',
    tagline: 'Complete lower-body power & stability session',
    durationMins: 50,
    muscles: ['Quads', 'Hamstrings', 'Glutes', 'Calves'],
    exercises: [
      { name: 'Barbell Back Squat', sets: 4, reps: 6, weight: 185 },
      { name: 'Romanian Deadlift', sets: 3, reps: 10, weight: 135 },
      { name: 'Bulgarian Lunge', sets: 3, reps: 10, weight: 35 },
      { name: 'Hams machine', sets: 3, reps: 12, weight: 90 },
      { name: 'Seated Calf Raise', sets: 4, reps: 15, weight: 90 },
    ],
  },
  {
    id: 'tpl-full-body',
    name: 'Full Body Strength',
    tagline: 'Hit every major muscle group in one efficient session',
    durationMins: 40,
    muscles: ['Quads', 'Chest', 'Back', 'Shoulders', 'Core'],
    exercises: [
      { name: 'Goblet Squat', sets: 3, reps: 10, weight: 60 },
      { name: 'Bench Press', sets: 3, reps: 8, weight: 135 },
      { name: 'Dumbbell row', sets: 3, reps: 10, weight: 55 },
      { name: 'Overhead Barbell Press', sets: 3, reps: 8, weight: 95 },
      { name: 'Planks', sets: 3, timeSeconds: 60 },
    ],
  },
  {
    id: 'tpl-core-cond',
    name: 'Core & Conditioning',
    tagline: 'Fast-paced core strength & athletic engine builder',
    durationMins: 25,
    muscles: ['Core', 'Glutes', 'Quads'],
    exercises: [
      { name: 'Kettlebell Swing', sets: 4, reps: 15, weight: 35 },
      { name: 'Hanging Leg Raise', sets: 3, reps: 12 },
      { name: 'Ab Wheel Rollout', sets: 3, reps: 10 },
      { name: 'Pallof Press', sets: 3, reps: 12, weight: 25 },
      { name: 'Planks', sets: 3, timeSeconds: 60 },
    ],
  },
]

export const instantiateTemplateRoutine = (template: WorkoutTemplate): Routine => ({
  id: makeId(),
  name: template.name,
  createdAt: new Date().toISOString(),
  exercises: template.exercises.map((item) => {
    const preset = findExercisePreset(item.name)
    return {
      id: makeId(),
      name: item.name,
      imageUrls: preset?.imageUrl ? [preset.imageUrl] : undefined,
      sets: item.sets,
      reps: item.reps,
      weight: item.weight,
      timeSeconds: item.timeSeconds,
      notes: item.notes,
    }
  }),
})
