/* Design-Tokens der Expo-App – dieselben Werte wie die Web-App (src/app/(frontend)/styles.css).
   Akzent Volt nur hier ändern (Marke: art/brand/mark.py). Dunkles Erscheinungsbild immer. */

export const color = {
  bg: '#101010',
  card: '#1a1a1a',
  card2: '#232323',
  line: '#2e2e2e',
  text: '#ededed',
  muted: '#979797',
  chalk: '#f4f4f4',
  accent: '#D4FF3A',
  onAccent: '#101010',
  accentDim: 'rgba(212, 255, 58, 0.10)',
  accentHi: 'rgba(212, 255, 58, 0.22)',
  accentLine: 'rgba(212, 255, 58, 0.45)',
  danger: '#ff6b5e',
  dangerDim: 'rgba(255, 90, 80, 0.10)',
  dangerLine: 'rgba(255, 90, 80, 0.28)',
  /** Glasflächen (Buttons, Segmente) */
  glass: 'rgba(255, 255, 255, 0.07)',
  glassLine: 'rgba(255, 255, 255, 0.12)',
  ghost: 'rgba(255, 255, 255, 0.055)',
  scrim: 'rgba(0, 0, 0, 0.5)',

  /* Zustands-Sprache (global.md): Kreideweiß = erledigt, Volt = jetzt/Auswahl, Grau = Nebeninfo/offen */
  /** erledigt/geschafft/trainiert (Fläche) – Inhalt darauf in onDone */
  done: '#f4f4f4',
  onDone: '#101010',
  /** Text auf Ghost-Knöpfen und hellen Nebenaktionen – nie grau */
  ghostText: '#ededed',
  /** offene Segmente/Spuren (Stufen-Segmente, Einheiten) */
  track: '#3d3d3d',
  /** Ring „offen“/„gesperrt“ an Stufen-Markern, Rand freier Bedienelemente (≥ 3:1 auf bg) */
  ringOpen: '#6e6e6e',
  /** Tag geplant: heller neutraler Ring */
  ringPlanned: '#cfcfcf',
  /** Tag verpasst: dünner grauer Ring */
  ringMissed: '#5c5c5c',
  /** Fläche freier Bedienelemente (Tage-Wähler, Bereichs-Pillen, Zähler-Knöpfe) */
  control: 'rgba(255, 255, 255, 0.07)',
  /** Rand freier Bedienelemente (≥ 3:1 auf bg) */
  controlLine: '#757575',
  /** gesperrter Hauptknopf: neutrale Fläche, grauer Text */
  disabledFill: '#262626',
  disabledText: '#979797',
} as const

/** Schriftfamilien (über expo-font aus app.config.ts eingebunden) */
export const font = {
  body: 'Barlow_400Regular',
  bodyMedium: 'Barlow_500Medium',
  bodySemi: 'Barlow_600SemiBold',
  bodyBold: 'Barlow_700Bold',
  displaySemi: 'BarlowCondensed_600SemiBold',
  displayBold: 'BarlowCondensed_700Bold',
  display: 'BarlowCondensed_800ExtraBold',
  displayBlack: 'BarlowCondensed_900Black',
} as const

export const radius = { sm: 8, md: 11, lg: 14, xl: 18, card: 20, sheet: 30, pill: 999 } as const
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 22, xxl: 32 } as const
/** Mindestgröße für Touch-Ziele (Gym, schwitzige Finger) */
export const TAP = 44
/** Seitenrand der Screens */
export const GUTTER = 20
