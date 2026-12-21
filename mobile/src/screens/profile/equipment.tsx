/* Ausrüstung (Profil und Onboarding-Schritt 2): kompakte 72-pt-Zeilen in „Grundausstattung“ und
   „Extras“, Gerät als Bildmotiv, Beschreibung „was zählt · wofür“, Auswahlkreis rechts. Boden und
   Wand gelten immer. Im Profil nach einer Änderung unten „Plan vorschlagen“; im Onboarding Schritt-
   Kopf, „Typische Geräte anhaken für“ Zuhause/Park/Studio, feste Zeile „Boden und Wand“ und eine
   Zählzeile über „Weiter“. (Web: EquipmentSheet) */
import { useState } from 'react'
import { Pressable, View } from 'react-native'
import * as L from '@lever/core/logic.ts'
import { platform } from '@lever/core/platform.ts'
import { t as tr, tn } from '@lever/core/i18n/index.ts'
import type { Equipment } from '@lever/domain/model.ts'
import { Button, color, font, Icon, radius, SheetScreen, Text, type IconName } from '@/ui'
import { useApp } from '@/state/app'
import { GearGroups, StepHead, SuggestFooter } from './parts'
import { gearOf, useProfile } from './shared'

const PRESET_ICON: Record<keyof typeof L.GEAR_PRESETS, IconName> = { home: 'home', park: 'park', gym: 'dumbbell' }

export function EquipmentPage({ onboarding }: { onboarding?: { onNext: () => void } } = {}) {
  const { t, ps } = useApp()
  const { profile, change } = useProfile(t)
  const [changed, setChanged] = useState(false)
  const toggle = (id: Equipment, on: boolean) => { setChanged(true); change(p => L.withGear(p, [id], on)) }
  const exercise = (id: string) => t.ix.exercises.get(id)
  const n = gearOf(profile).length

  if (onboarding) return (
    <SheetScreen footer={<>
      <Text variant="small" style={{ textAlign: 'center', color: color.text, fontFamily: font.bodySemi }} accessibilityLiveRegion="polite">
        {n ? tn('onboarding.equipment.count', n) : tr('onboarding.equipment.none')}
      </Text>
      <Button variant="primary" icon="arrowRight" iconAfter title={tr('onboarding.equipment.next')} onPress={onboarding.onNext} />
    </>}>
      <StepHead eyebrow={tr('onboarding.step', { n: 2 })} title={tr('onboarding.equipment.title')} sub={tr('onboarding.equipment.sub')} />
      <Text variant="small" style={{ color: color.text }}>{tr('onboarding.equipment.presets')}</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {(Object.keys(L.GEAR_PRESETS) as (keyof typeof L.GEAR_PRESETS)[]).map(k => (
          <Pressable key={k} accessibilityRole="button" accessibilityLabel={tr('onboarding.equipment.presetA11y', { name: tr(`onboarding.equipment.preset.${k}`) })}
            onPress={() => { platform().signals.haptic('tap'); change(p => L.withGear(p, L.GEAR_PRESETS[k], true)) }}
            style={({ pressed }) => ({
              flex: 1, minHeight: 44, borderRadius: radius.pill, borderWidth: 1, borderColor: color.controlLine, flexDirection: 'row', gap: 8,
              alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? 'rgba(255,255,255,0.14)' : color.control,
            })}>
            <Icon name={PRESET_ICON[k]} size={16} color={color.text} />
            <Text style={{ fontFamily: font.bodySemi, fontSize: 15, color: color.text }}>{tr(`onboarding.equipment.preset.${k}`)}</Text>
          </Pressable>
        ))}
      </View>
      {/* immer dabei – keine Auswahl, darum ohne Fläche */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 8, paddingLeft: 10, paddingRight: 16 }}
        accessible accessibilityLabel={`${tr('profile.gear.floor.name')}, ${tr('profile.gear.floor.text')}`}>
        <View style={{ width: 56, height: 56, borderRadius: radius.md, overflow: 'hidden', backgroundColor: '#2a2a2a' }}>
          <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 22, backgroundColor: '#3a3a3a' }} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontFamily: font.display, fontSize: 18, lineHeight: 20, color: color.text, textTransform: 'uppercase' }}>{tr('profile.gear.floor.name')}</Text>
          <Text variant="small">{tr('profile.gear.floor.text')}</Text>
        </View>
        <Icon name="check" size={18} color={color.done} weight="bold" />
      </View>
      <GearGroups equipment={profile.equipment} onToggle={toggle} exercise={exercise} caps />
    </SheetScreen>
  )

  return (
    <SheetScreen title={tr('profile.row.equipment')} sub={tr('profile.gear.sub')}
      footer={changed && (ps.suggestion || ps.hidden) ? <SuggestFooter note={tr('profile.gear.saved')} /> : undefined}>
      <GearGroups equipment={profile.equipment} onToggle={toggle} exercise={exercise}
        afterBasic={<Text variant="small" style={{ marginLeft: 4 }}>{tr('profile.gear.always')}</Text>} />
    </SheetScreen>
  )
}
