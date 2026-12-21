/* Profil › Körpergewicht: Grundlage, um Sätze mit und ohne Zusatzgewicht zu vergleichen */
import { BODYWEIGHT } from '@lever/domain/model.ts'
import * as L from '@lever/core/logic.ts'
import { t as tr } from '@lever/core/i18n/index.ts'
import { useApp } from '@/state/app'
import { Button, SheetScreen, Stepper, Text } from '@/ui'
import { useProfile } from './shared'

export function BodyPage() {
  const { t } = useApp()
  const { profile, change } = useProfile(t)
  const kg = profile.bodyweightKg
  const by = (n: number) => change(p => ({ ...p, bodyweightKg: Math.min(BODYWEIGHT.max, Math.max(BODYWEIGHT.min, (p.bodyweightKg ?? BODYWEIGHT.fallback) + n)) }))
  return (
    <SheetScreen title={tr('coach.body.row')} sub={kg ? undefined : tr('coach.body.none', { n: BODYWEIGHT.fallback })}>
      <Stepper label={tr('coach.body.row')} value={kg ? `${L.fmtNum(kg)} kg` : '–'}
        minusLabel={tr('coach.body.less')} plusLabel={tr('coach.body.more')} onMinus={() => by(-1)} onPlus={() => by(1)} />
      <Text variant="muted">{tr('coach.body.intro')}</Text>
      {kg ? <Button variant="ghost" icon="trash" title={tr('coach.body.remove')} onPress={() => change(({ bodyweightKg: _, ...p }) => p)} /> : null}
    </SheetScreen>
  )
}
