/* Karte „KI-Coach“ im Plan-Tab: einrichten, läuft gerade, wartender Plan oder letzte Einschätzung */
import { ActivityIndicator, View } from 'react-native'
import { router } from 'expo-router'
import * as L from '@lever/core/logic.ts'
import { t as tr, tn } from '@lever/core/i18n/index.ts'
import { useApp } from '@/state/app'
import { Card, color, font, Icon, Text } from '@/ui'

/** Datum der Auswertung („21. Dez.“) */
export const reportDate = (at: number) => L.fmtShortDate(L.localDate(new Date(at)))

export function CoachCard() {
  const { coach } = useApp()
  const { report, pending } = coach
  const open = () => router.push(coach.on ? '/coach' : '/profile/coach')
  const waiting = !!pending && !coach.blocked && coach.confirm
  const text = !coach.on ? tr('coach.promo')
    : coach.busy ? tr('coach.runningSub')
    : waiting ? tn('coach.waiting', pending.changes)
    : pending && coach.blocked ? tr(coach.blocked === 'today' ? 'coach.tomorrow' : 'coach.afterSession')
    : coach.error ? coach.error
    : report?.summary ?? tr('coach.noPlan')
  const more = !coach.on ? tr('coach.setUp') : tr('coach.open')
  return (
    <Card active={waiting} onPress={open} label={`${tr('coach.title')}, ${text}`} style={waiting ? { backgroundColor: color.accentDim } : undefined}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Icon name="bolt" size={22} color={color.accent} />
        <Text variant="title" style={{ flex: 1 }}>{coach.busy ? tr('coach.running') : tr('coach.title')}</Text>
        {coach.busy ? <ActivityIndicator color={color.accent} />
          : coach.on && report ? <Text variant="small">{reportDate(report.at)}</Text>
          : null}
      </View>
      <Text variant="muted" numberOfLines={4}>{text}</Text>
      {(!coach.on || report || pending) && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}>
          <Text style={{ fontFamily: font.bodyBold, fontSize: 14, color: color.accent }}>{more}</Text>
          <Icon name="right" size={12} color={color.accent} />
        </View>
      )}
    </Card>
  )
}
