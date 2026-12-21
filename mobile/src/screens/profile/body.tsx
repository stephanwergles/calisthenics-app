/* Profil › Körpergewicht: Grundlage, um Sätze mit und ohne Zusatzgewicht zu vergleichen.
   Zähler mit Ziffernblock (Kommazahl), ohne Angabe „–“ und der Hinweis, womit gerechnet wird. */
import { BODYWEIGHT } from '@lever/domain/model.ts'
import * as L from '@lever/core/logic.ts'
import { t as tr } from '@lever/core/i18n/index.ts'
import { useApp } from '@/state/app'
import { Button, Counter, SheetScreen, Text } from '@/ui'
import { useProfile } from './shared'

export function BodyPage() {
  const { t } = useApp()
  const { profile, change } = useProfile(t)
  const kg = profile.bodyweightKg
  return (
    <SheetScreen title={tr('coach.body.row')} sub={kg ? undefined : tr('coach.body.none', { n: BODYWEIGHT.fallback })}>
      <Counter value={kg ?? BODYWEIGHT.fallback} min={BODYWEIGHT.min} max={BODYWEIGHT.max} step={0.5} decimal size={64} buttonSize={56}
        label={tr('coach.body.row')} unit="kg" format={v => (kg ? L.fmtNum(v) : '–')}
        onChange={v => change(p => ({ ...p, bodyweightKg: v }))} />
      <Text variant="muted">{tr('coach.body.intro')}</Text>
      {kg ? <Button variant="ghost" icon="trash" title={tr('coach.body.remove')} onPress={() => change(({ bodyweightKg: _, ...p }) => p)} /> : null}
    </SheetScreen>
  )
}
