/* Navigation: Präsentationsarten und Header-Bausteine an einer Stelle.
   - formSheet: Aufgabe mit Detents (Satz erfassen, Phase, Cardio) – Glas nur angedeutet (SHEET_BG)
   - modal: großes Sheet (iOS pageSheet), darin ggf. eigener Stack mit Push-Seiten
   - stackScreenOptions: Push-Seiten mit transparentem nativen Header → Zurück ist der echte
     Glas-Button von iOS, Titel steht im Inhalt (Display-Schrift)
   - CloseButton / HeaderButton: native Toolbar-Buttons (Glas) oben rechts */
import { Platform, Pressable, TextInput, View } from 'react-native'
import { router, Stack, useNavigation } from 'expo-router'
import type { NativeStackNavigationOptions } from 'expo-router'
import { t } from '@lever/core/i18n/index.ts'
import { color, font } from '@/ui/theme'
import { Icon, sf, type IconName } from '@/ui/icon'
import { Text } from '@/ui/text'

/* Browser-Fassung (nur Entwicklung, z. B. Screens für Paraframe): die nativen Köpfe (großer Titel, Glas-Knöpfe)
   gibt es dort nicht – stattdessen gezeichnete Entsprechungen. */
const web = Platform.OS === 'web'
function WebGlassButton({ icon, onPress, label }: { icon: IconName; onPress: () => void; label: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={{ width: 44, height: 44, borderRadius: 22,
      alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(38,38,38,0.86)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' }}>
      <Icon name={icon} size={20} color={color.text} />
    </Pressable>
  )
}
function WebTabHeader({ title, syncError, search, action }: { title: string; syncError?: boolean; search?: { placeholder: string; onChange: (q: string) => void }; action?: TabAction }) {
  return (
    <View style={{ backgroundColor: color.bg, paddingTop: 54, paddingHorizontal: 20, paddingBottom: 6, gap: 10 }}>
      <View style={{ position: 'absolute', top: 8, right: 16, flexDirection: 'row', gap: 8 }}>
        {action && <WebGlassButton icon={action.icon} label={action.label} onPress={action.onPress} />}
        <WebGlassButton icon={syncError ? 'warning' : 'user'} label={t('app.profileButton', { status: '' })} onPress={() => router.push('/profile')} />
      </View>
      <Text style={{ fontFamily: font.displayBlack, fontSize: 42, lineHeight: 44, color: color.text }}>{title.toUpperCase()}</Text>
      {search && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, borderRadius: 10, paddingHorizontal: 8, backgroundColor: 'rgba(118,118,128,0.24)' }}>
          <Icon name="search" size={16} color={color.muted} />
          <TextInput placeholder={search.placeholder} placeholderTextColor={color.muted} onChangeText={search.onChange}
            style={{ flex: 1, color: color.text, fontSize: 17, outlineStyle: 'none' } as never} />
        </View>
      )}
    </View>
  )
}

/** Sheet-Hintergrund: fast deckend – bei reinem Glas schien z. B. der Volt-Button dahinter durch
    und nahm Knöpfen im Sheet den Kontrast */
export const SHEET_BG = Platform.OS === 'ios' ? 'rgba(26, 26, 26, 0.9)' : color.card

export const formSheet = (detents: number[] = [0.6, 1]): NativeStackNavigationOptions => ({
  presentation: 'formSheet',
  sheetGrabberVisible: true,
  sheetAllowedDetents: detents,
  contentStyle: { backgroundColor: SHEET_BG },
  headerShown: false,
})

export const modal = (): NativeStackNavigationOptions => ({
  presentation: 'modal',
  headerShown: false,
  contentStyle: { backgroundColor: color.bg },
})

/** Modal ohne eigenen Stack, aber mit transparentem nativen Kopf für Glas-Buttons (Schließen,
    Zurück) – im Root-Layout gesetzt; Optionen aus dem Screen selbst greifen hier nicht zuverlässig */
export const modalWithHeader = (): NativeStackNavigationOptions => ({
  ...modal(),
  headerShown: true,
  headerTransparent: true,
  headerShadowVisible: false,
  title: '',
  headerTitle: '',
  headerBackButtonDisplayMode: 'minimal',
  headerTintColor: color.text,
})

/** für Stacks in Modals und Tabs: transparenter Header, nur Glas-Zurück ohne Text */
export const stackScreenOptions: NativeStackNavigationOptions = {
  headerTransparent: true,
  headerShadowVisible: false,
  title: '',
  headerTitle: '',
  headerBackButtonDisplayMode: 'minimal',
  headerTintColor: color.text,
  contentStyle: { backgroundColor: color.bg },
  ...(web ? { header: ({ navigation, back }) => back
    ? <View style={{ paddingTop: 8, paddingLeft: 16 }}><WebGlassButton icon="left" label={t('common.back')} onPress={() => navigation.goBack()} /></View>
    : null } : {}),
}

/** Glas-Button oben rechts im nativen Header (iOS-Toolbar) */
export function HeaderButton({ icon, onPress, label, prominent }: { icon: IconName; onPress: () => void; label: string; prominent?: boolean }) {
  return (
    <Stack.Toolbar placement="right">
      <Stack.Toolbar.Button icon={sf(icon) as never} onPress={onPress} accessibilityLabel={label} variant={prominent ? 'prominent' : 'plain'}
        tintColor={prominent ? color.accent : undefined} />
    </Stack.Toolbar>
  )
}

/** Schließen (Modal ganz zu) */
export function CloseButton({ onPress }: { onPress?: () => void }) {
  return <HeaderButton icon="close" label={t('common.close')} onPress={onPress ?? (() => router.dismiss())} />
}

/** Schließen nur, wenn die Seite die erste im Modal-Stack ist (direkt geöffnet, z. B. /profile/days);
    weiter hinten gibt es das native Zurück */
export function CloseIfRoot() {
  const nav = useNavigation()
  if ((nav.getState()?.index ?? 0) !== 0) return null
  return <CloseButton />
}

/** Kopf der Tab-Seiten: großer iOS-Titel (Barlow Condensed), der beim Scrollen klein und sticky
    wird, rechts der Profil-Button. Die ScrollView muss das erste Element der Seite sein. */
/** zusätzlicher Glas-Knopf links neben dem Profil (z. B. „+“ für Cardio im Log) */
export interface TabAction { icon: IconName; label: string; onPress: () => void }

export function TabHeader({ title, syncError, search, action }: {
  title: string; syncError?: boolean
  /** native Suchleiste unter dem großen Titel */
  search?: { placeholder: string; onChange: (q: string) => void }
  /** optional: weiterer Knopf oben rechts */
  action?: TabAction
}) {
  return (
    <>
      <Stack.Screen options={{
        ...(search ? { headerSearchBarOptions: {
          placeholder: search.placeholder, hideWhenScrolling: false, autoCapitalize: 'none' as const,
          onChangeText: (e: { nativeEvent: { text: string } }) => search.onChange(e.nativeEvent.text),
          onCancelButtonPress: () => search.onChange(''),
        } } : {}),
        title: title.toUpperCase(),
        headerTitle: title.toUpperCase(),
        headerLargeTitleEnabled: true,
        headerTransparent: true,
        headerShadowVisible: false,
        headerLargeTitleShadowVisible: false,
        headerLargeTitleStyle: { fontFamily: font.displayBlack, fontSize: 42, color: color.text },
        headerTitleStyle: { fontFamily: font.display, fontSize: 20, color: color.text },
        ...(web ? { headerTransparent: false, header: () => <WebTabHeader title={title} syncError={syncError} search={search} action={action} /> } : {}),
      }} />
      {action ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button icon={sf(action.icon) as never} onPress={action.onPress} accessibilityLabel={action.label} />
          <Stack.Toolbar.Button icon={sf(syncError ? 'warning' : 'user') as never} onPress={() => router.push('/profile')} accessibilityLabel={t('app.profileButton', { status: '' })} />
        </Stack.Toolbar>
      ) : <HeaderButton icon={syncError ? 'warning' : 'user'} label={t('app.profileButton', { status: '' })} onPress={() => router.push('/profile')} />}
    </>
  )
}
