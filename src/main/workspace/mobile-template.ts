/**
 * The files of a new mobile app: Expo (React Native), one code base for Android and iOS. Pure module.
 * The versions are those of one Expo SDK and are raised together (`expo/bundledNativeModules.json`).
 */
import type { MobilePlatform } from '@shared/mobile'

/** `name` as a part of an identifier: lowercase letters and digits, words split by `separator`. */
function simplified(name: string, separator: string): string {
  return name
    .toLowerCase()
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .join(separator)
}

const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`

function readme(name: string, platforms: readonly MobilePlatform[], polish: boolean): string {
  const android = platforms.includes('android')
  const ios = platforms.includes('ios')
  const lines = polish
    ? [
        `# ${name}`,
        '',
        'Aplikacja mobilna (Expo / React Native). Kod ekranu jest w `App.tsx`.',
        '',
        '## Test na żywo na telefonie',
        '',
        '1. Zainstaluj na komputerze Node.js, a na telefonie aplikację **Expo Go**.',
        '2. Podłącz telefon i komputer do tej samej sieci Wi-Fi.',
        '3. W PlanetoIDE otwórz Live Preview i wybierz „Test na telefonie” (albo `npm install`, potem `npm start`).',
        '4. Zeskanuj kod QR z terminala. Po każdym zapisie pliku aplikacja odświeża się sama.',
        '',
        'Telefon nie łączy się? Zezwól Node.js w zaporze Windows albo uruchom `npx expo start --tunnel`.',
        ...(android ? ['', 'Emulator Androida (wymaga Android Studio): `npm run android`.'] : []),
        '',
        '## Budowanie aplikacji',
        '',
        'Budowanie odbywa się w chmurze Expo (EAS) i wymaga darmowego konta Expo.',
        ...(android ? ['', '- Plik APK na Androida: `npm run build:apk`'] : []),
        ...(ios
          ? ['', '- iPhone: `npm run build:ios` (wymaga płatnego konta Apple Developer)']
          : []),
      ]
    : [
        `# ${name}`,
        '',
        'A mobile app (Expo / React Native). The screen is in `App.tsx`.',
        '',
        '## Live test on a phone',
        '',
        '1. Install Node.js on the computer and the **Expo Go** app on the phone.',
        '2. Connect the phone and the computer to the same Wi-Fi.',
        '3. In PlanetoIDE open Live Preview and choose "Test on Phone" (or `npm install`, then `npm start`).',
        '4. Scan the QR code in the terminal. The app reloads by itself on every save.',
        '',
        'The phone does not connect? Allow Node.js in Windows Firewall, or run `npx expo start --tunnel`.',
        ...(android ? ['', 'Android emulator (needs Android Studio): `npm run android`.'] : []),
        '',
        '## Building the app',
        '',
        'Builds run in the Expo cloud (EAS) and need a free Expo account.',
        ...(android ? ['', '- Android APK file: `npm run build:apk`'] : []),
        ...(ios
          ? ['', '- iPhone: `npm run build:ios` (needs a paid Apple Developer account)']
          : []),
      ]
  return `${lines.join('\n')}\n`
}

function screen(name: string, polish: boolean): string {
  const hint = polish
    ? 'Edytuj App.tsx i zapisz, a zobaczysz zmianę na telefonie.'
    : 'Edit App.tsx and save to see the change on your phone.'
  return `import { StatusBar } from 'expo-status-bar'
import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'

export default function App() {
  const [count, setCount] = useState(0)

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{${JSON.stringify(name)}}</Text>
      <Text style={styles.hint}>{${JSON.stringify(hint)}}</Text>
      <Pressable style={styles.button} onPress={() => setCount(count + 1)}>
        <Text style={styles.buttonText}>${polish ? 'Kliknięcia' : 'Taps'}: {count}</Text>
      </Pressable>
      <StatusBar style="auto" />
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  title: { fontSize: 28, fontWeight: 'bold' },
  hint: { fontSize: 16, textAlign: 'center', color: '#555' },
  button: { backgroundColor: '#7c3aed', borderRadius: 8, paddingHorizontal: 24, paddingVertical: 12 },
  buttonText: { color: '#fff', fontSize: 16 },
})
`
}

/** File name -> content. All of them go into the root of the new folder. */
export function mobileTemplate(
  name: string,
  platforms: readonly MobilePlatform[],
  polish: boolean,
): Readonly<Record<string, string>> {
  const android = platforms.includes('android')
  const ios = platforms.includes('ios')
  const slug = simplified(name, '-') || 'mobile-app'
  /** Valid for both stores: no dashes or underscores, and it starts with a letter. */
  const identifier = `com.example.app${simplified(name, '')}`

  return {
    'package.json': json({
      name: slug,
      version: '1.0.0',
      private: true,
      main: 'index.ts',
      scripts: {
        start: 'expo start',
        ...(android && {
          android: 'expo start --android',
          'build:apk': 'npx eas-cli@latest build --platform android --profile preview',
        }),
        ...(ios && { 'build:ios': 'npx eas-cli@latest build --platform ios --profile preview' }),
      },
      dependencies: {
        expo: '~58.1.5',
        'expo-status-bar': '~58.0.6',
        react: '19.3.0',
        'react-native': '0.88.2',
      },
      devDependencies: { '@types/react': '~19.3.0', typescript: '~6.0.3' },
    }),
    'app.json': json({
      expo: {
        name,
        slug,
        version: '1.0.0',
        orientation: 'portrait',
        // "web" is what the phone preview inside the IDE shows.
        platforms: [...platforms, 'web'],
        ...(android && { android: { package: identifier } }),
        ...(ios && { ios: { bundleIdentifier: identifier, supportsTablet: true } }),
      },
    }),
    'eas.json': json({
      build: {
        preview: {
          distribution: 'internal',
          // Without this Android gets an .aab, which cannot be installed by hand.
          ...(android && { android: { buildType: 'apk' } }),
        },
        production: {},
      },
    }),
    'index.ts': `import { registerRootComponent } from 'expo'
import App from './App'

registerRootComponent(App)
`,
    'App.tsx': screen(name, polish),
    'tsconfig.json': json({ extends: 'expo/tsconfig.base', compilerOptions: { strict: true } }),
    '.gitignore': 'node_modules/\n.expo/\ndist/\nandroid/\nios/\n.env*.local\n',
    'README.md': readme(name, platforms, polish),
  }
}
