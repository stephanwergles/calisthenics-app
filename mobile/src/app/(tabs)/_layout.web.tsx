/* Browser-Fassung der Tab-Leiste (nur Entwicklung, z. B. Screens für Paraframe): NativeTabs zeichnet im Browser
   eine Leiste oben. Hier stattdessen wie auf dem iPhone unten als schwebende Glas-Leiste, darüber die laufende
   Session (Mini-Player). Gleiche Tabs, Namen und Icons wie _layout.tsx. */
import { Tabs } from 'expo-router'
import { Pressable, Text, View } from 'react-native'
import { t as tr } from '@lever/core/i18n/index.ts'
import { useApp } from '@/state/app'
import { SessionBar } from '@/components/session-bar'
import { color, Icon, type IconName } from '@/ui'

const TABS: Record<string, [string, IconName]> = {
  '(today)': ['app.tab.train', 'today'], '(plan)': ['app.tab.plan', 'plan'], '(skills)': ['app.tab.skills', 'skills'], '(log)': ['app.tab.history', 'history'],
}

type BarProps = { state: { index: number; routes: { key: string; name: string }[] }; navigation: { navigate(name: string): void } }

function Bar({ state, navigation }: BarProps) {
  const { t, ps } = useApp()
  return (
    <View style={{ position: 'absolute', left: 16, right: 16, bottom: 22, gap: 8 }}>
      {t.active ? <SessionBar compact={false} /> : null}
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', height: 62, borderRadius: 31, padding: 4,
        backgroundColor: 'rgba(38,38,38,0.86)', backdropFilter: 'blur(20px)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' } as never}>
        {state.routes.filter(r => TABS[r.name]).map((r, i) => {
          const [label, icon] = TABS[r.name], on = state.index === i, c = on ? color.accent : color.text
          return (
            <Pressable key={r.key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => navigation.navigate(r.name)}
              style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: 27, backgroundColor: on ? 'rgba(255,255,255,0.08)' : 'transparent' }}>
              <View>
                <Icon name={icon} size={22} color={c} />
                {r.name === '(plan)' && ps.suggestion ? <View style={{ position: 'absolute', top: -1, right: -5, width: 8, height: 8, borderRadius: 4, backgroundColor: color.accent }} /> : null}
              </View>
              <Text style={{ fontFamily: 'Barlow_600SemiBold', fontSize: 10, color: c }}>{tr(label as never)}</Text>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={props => <Bar {...(props as unknown as BarProps)} />}>
      {Object.keys(TABS).map(name => <Tabs.Screen key={name} name={name} />)}
    </Tabs>
  )
}
