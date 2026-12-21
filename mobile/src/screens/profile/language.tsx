/* Sprache: Systemsprache, Deutsch oder English (Beta) – gilt pro Gerät, wechselt sofort.
   Zeilen 56 pt mit Trennlinien, alle Namen hell, Auswahl als Radio. (Web: LanguagePage) */
import { EN_BETA, t as tr, type LocaleChoice } from '@lever/core/i18n/index.ts'
import { platform } from '@lever/core/platform.ts'
import { SheetScreen } from '@/ui'
import { useApp } from '@/state/app'
import { RadioRows } from './parts'

export function LanguagePage() {
  const { localeChoice, changeLocale } = useApp()
  // Systemsprache zeigt, was sie gerade bedeutet (Sprache des iPhones)
  const lang = tr(platform().systemLanguage().toLowerCase().startsWith('de') ? 'profile.language.de' : 'profile.language.en')
  return (
    <SheetScreen title={tr('profile.language.title')} sub={tr('profile.language.sub')}>
      <RadioRows onPick={id => changeLocale(id as LocaleChoice)} items={[
        { id: 'system', title: tr('profile.language.system'), sub: tr('profile.language.systemSub', { lang }), on: localeChoice === 'system' },
        { id: 'de', title: tr('profile.language.de'), on: localeChoice === 'de' },
        { id: 'en', title: tr('profile.language.en'), badge: EN_BETA ? tr('profile.language.beta') : undefined, on: localeChoice === 'en' },
      ]} />
    </SheetScreen>
  )
}
