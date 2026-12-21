/* English: ui – texts of the shared building blocks (mobile/src/ui) */
import type { Shape } from '..'
import type { ui as de } from '../de/ui'

export const ui: Shape<typeof de> = {
  day: {
    trained: ', trained',
    planned: ', planned',
    missed: ', missed',
    today: ', today',
    cardio: ', cardio',
  },
  step: {
    done: 'done',
    current: 'current stage',
    open: 'open',
    locked: 'locked',
    goal: 'Your goal',
  },
  stepN: 'Stage {n}',
  stage: 'Stage {i} of {n}',
  counter: {
    less: 'Decrease {label}',
    more: 'Increase {label}',
    editHint: 'Double-tap to type the number',
  },
}
