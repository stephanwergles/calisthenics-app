/* Link mit iOS-Kontextmenü (lange drücken) und optionaler Vorschau. Im Browser (nur Entwicklung, z. B.
   Screens für Paraframe) gibt es Link.Trigger/Menu nicht – dort bleibt es ein einfacher Link. */
import type { ReactElement, ReactNode } from 'react'
import { Link, type Href } from 'expo-router'

export function MenuLink({ href, onPress, preview, menu, children }: {
  href: Href; onPress?: () => void; preview?: boolean; menu?: ReactNode; children: ReactElement
}) {
  if (process.env.EXPO_OS === 'web') return <Link href={href} asChild onPress={onPress}>{children}</Link>
  return (
    <Link href={href} asChild onPress={onPress}>
      <Link.Trigger>{children}</Link.Trigger>
      {preview && <Link.Preview />}
      {menu}
    </Link>
  )
}
