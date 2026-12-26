/**
 * The files of a new iPhone app: a SwiftUI project that Xcode 16 and newer opens and builds as it
 * is. The project names only its source folder, so files added to it need no entry. Pure module.
 */

/** Modules and types of the system that the generated code needs under their own name. */
const RESERVED = new Set([
  'App',
  'Color',
  'Combine',
  'Foundation',
  'Scene',
  'Swift',
  'SwiftUI',
  'Text',
  'UIKit',
  'View',
])

/** `name` as a Swift module: ASCII letters and digits, every word capitalized. */
export function swiftIdentifier(name: string): string {
  const joined = name
    .replaceAll('ł', 'l')
    .replaceAll('Ł', 'L')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .split(/[^A-Za-z0-9]+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('')
  if (joined === '') return 'MyApp'
  if (/^\d/.test(joined)) return `App${joined}`
  return RESERVED.has(joined) ? `${joined}App` : joined
}

const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`

/** The escapes of JSON for quotes and backslashes are those of Swift and of project files. */
const quoted = (text: string): string => JSON.stringify(text)

const INFO = { author: 'xcode', version: 1 }

/** Object identifiers only have to be unique within the file. */
const ID = {
  app: 'A10000000000000000000001',
  sources: 'A10000000000000000000002',
  frameworksPhase: 'A10000000000000000000003',
  mainGroup: 'A10000000000000000000004',
  products: 'A10000000000000000000005',
  target: 'A10000000000000000000006',
  sourcesPhase: 'A10000000000000000000007',
  resourcesPhase: 'A10000000000000000000008',
  project: 'A10000000000000000000009',
  projectDebug: 'A1000000000000000000000A',
  projectRelease: 'A1000000000000000000000B',
  targetDebug: 'A1000000000000000000000C',
  targetRelease: 'A1000000000000000000000D',
  projectConfigurations: 'A1000000000000000000000E',
  targetConfigurations: 'A1000000000000000000000F',
} as const

type Settings = Readonly<Record<string, string>>

function configuration(id: string, name: string, settings: Settings): string {
  const lines = Object.entries(settings)
    .sort(([left], [right]) => (left < right ? -1 : 1))
    .map(([key, value]) => `\t\t\t\t${key} = ${value};\n`)
  return `\t\t${id} /* ${name} */ = {
\t\t\tisa = XCBuildConfiguration;
\t\t\tbuildSettings = {
${lines.join('')}\t\t\t};
\t\t\tname = ${name};
\t\t};
`
}

function phase(id: string, name: 'Sources' | 'Frameworks' | 'Resources'): string {
  return `\t\t${id} /* ${name} */ = {
\t\t\tisa = PBX${name}BuildPhase;
\t\t\tbuildActionMask = 2147483647;
\t\t\tfiles = (
\t\t\t);
\t\t\trunOnlyForDeploymentPostprocessing = 0;
\t\t};
`
}

function configurations(id: string, debug: string, release: string): string {
  return `\t\t${id} = {
\t\t\tisa = XCConfigurationList;
\t\t\tbuildConfigurations = (
\t\t\t\t${debug} /* Debug */,
\t\t\t\t${release} /* Release */,
\t\t\t);
\t\t\tdefaultConfigurationIsVisible = 0;
\t\t\tdefaultConfigurationName = Release;
\t\t};
`
}

function projectFile(name: string, id: string): string {
  const shared: Settings = {
    ALWAYS_SEARCH_USER_PATHS: 'NO',
    CLANG_ENABLE_MODULES: 'YES',
    CLANG_ENABLE_OBJC_ARC: 'YES',
    ENABLE_USER_SCRIPT_SANDBOXING: 'YES',
    IPHONEOS_DEPLOYMENT_TARGET: '17.0',
    SDKROOT: 'iphoneos',
  }
  const target: Settings = {
    ASSETCATALOG_COMPILER_APPICON_NAME: 'AppIcon',
    ASSETCATALOG_COMPILER_GLOBAL_ACCENT_COLOR_NAME: 'AccentColor',
    CODE_SIGN_STYLE: 'Automatic',
    CURRENT_PROJECT_VERSION: '1',
    ENABLE_PREVIEWS: 'YES',
    GENERATE_INFOPLIST_FILE: 'YES',
    INFOPLIST_KEY_CFBundleDisplayName: quoted(name),
    INFOPLIST_KEY_UIApplicationSceneManifest_Generation: 'YES',
    INFOPLIST_KEY_UILaunchScreen_Generation: 'YES',
    INFOPLIST_KEY_UISupportedInterfaceOrientations: quoted(
      'UIInterfaceOrientationPortrait UIInterfaceOrientationLandscapeLeft UIInterfaceOrientationLandscapeRight',
    ),
    INFOPLIST_KEY_UISupportedInterfaceOrientations_iPad: quoted(
      'UIInterfaceOrientationPortrait UIInterfaceOrientationPortraitUpsideDown UIInterfaceOrientationLandscapeLeft UIInterfaceOrientationLandscapeRight',
    ),
    LD_RUNPATH_SEARCH_PATHS: quoted('$(inherited) @executable_path/Frameworks'),
    MARKETING_VERSION: '1.0',
    PRODUCT_BUNDLE_IDENTIFIER: `com.example.${id.toLowerCase()}`,
    PRODUCT_NAME: '"$(TARGET_NAME)"',
    SWIFT_EMIT_LOC_STRINGS: 'YES',
    SWIFT_VERSION: '5.0',
    TARGETED_DEVICE_FAMILY: '"1,2"',
  }
  return `// !$*UTF8*$!
{
\tarchiveVersion = 1;
\tclasses = {
\t};
\tobjectVersion = 77;
\tobjects = {

\t\t${ID.app} /* ${id}.app */ = {
\t\t\tisa = PBXFileReference;
\t\t\texplicitFileType = wrapper.application;
\t\t\tincludeInIndex = 0;
\t\t\tpath = ${id}.app;
\t\t\tsourceTree = BUILT_PRODUCTS_DIR;
\t\t};
\t\t${ID.sources} /* ${id} */ = {
\t\t\tisa = PBXFileSystemSynchronizedRootGroup;
\t\t\tpath = ${id};
\t\t\tsourceTree = "<group>";
\t\t};
\t\t${ID.mainGroup} = {
\t\t\tisa = PBXGroup;
\t\t\tchildren = (
\t\t\t\t${ID.sources} /* ${id} */,
\t\t\t\t${ID.products} /* Products */,
\t\t\t);
\t\t\tsourceTree = "<group>";
\t\t};
\t\t${ID.products} /* Products */ = {
\t\t\tisa = PBXGroup;
\t\t\tchildren = (
\t\t\t\t${ID.app} /* ${id}.app */,
\t\t\t);
\t\t\tname = Products;
\t\t\tsourceTree = "<group>";
\t\t};
\t\t${ID.target} /* ${id} */ = {
\t\t\tisa = PBXNativeTarget;
\t\t\tbuildConfigurationList = ${ID.targetConfigurations};
\t\t\tbuildPhases = (
\t\t\t\t${ID.sourcesPhase} /* Sources */,
\t\t\t\t${ID.frameworksPhase} /* Frameworks */,
\t\t\t\t${ID.resourcesPhase} /* Resources */,
\t\t\t);
\t\t\tbuildRules = (
\t\t\t);
\t\t\tdependencies = (
\t\t\t);
\t\t\tfileSystemSynchronizedGroups = (
\t\t\t\t${ID.sources} /* ${id} */,
\t\t\t);
\t\t\tname = ${id};
\t\t\tproductName = ${id};
\t\t\tproductReference = ${ID.app} /* ${id}.app */;
\t\t\tproductType = "com.apple.product-type.application";
\t\t};
\t\t${ID.project} /* Project object */ = {
\t\t\tisa = PBXProject;
\t\t\tattributes = {
\t\t\t\tBuildIndependentTargetsInParallel = 1;
\t\t\t\tLastSwiftUpdateCheck = 1600;
\t\t\t\tLastUpgradeCheck = 1600;
\t\t\t};
\t\t\tbuildConfigurationList = ${ID.projectConfigurations};
\t\t\tdevelopmentRegion = en;
\t\t\thasScannedForEncodings = 0;
\t\t\tknownRegions = (
\t\t\t\ten,
\t\t\t\tBase,
\t\t\t);
\t\t\tmainGroup = ${ID.mainGroup};
\t\t\tminimizedProjectReferenceProxies = 1;
\t\t\tpreferredProjectObjectVersion = 77;
\t\t\tproductRefGroup = ${ID.products} /* Products */;
\t\t\tprojectDirPath = "";
\t\t\tprojectRoot = "";
\t\t\ttargets = (
\t\t\t\t${ID.target} /* ${id} */,
\t\t\t);
\t\t};
${phase(ID.sourcesPhase, 'Sources')}${phase(ID.frameworksPhase, 'Frameworks')}${phase(
    ID.resourcesPhase,
    'Resources',
  )}${configuration(ID.projectDebug, 'Debug', {
    ...shared,
    DEBUG_INFORMATION_FORMAT: 'dwarf',
    ENABLE_TESTABILITY: 'YES',
    GCC_OPTIMIZATION_LEVEL: '0',
    ONLY_ACTIVE_ARCH: 'YES',
    SWIFT_ACTIVE_COMPILATION_CONDITIONS: '"DEBUG $(inherited)"',
    SWIFT_OPTIMIZATION_LEVEL: '"-Onone"',
  })}${configuration(ID.projectRelease, 'Release', {
    ...shared,
    DEBUG_INFORMATION_FORMAT: '"dwarf-with-dsym"',
    SWIFT_COMPILATION_MODE: 'wholemodule',
    VALIDATE_PRODUCT: 'YES',
  })}${configuration(ID.targetDebug, 'Debug', target)}${configuration(
    ID.targetRelease,
    'Release',
    target,
  )}${configurations(ID.projectConfigurations, ID.projectDebug, ID.projectRelease)}${configurations(
    ID.targetConfigurations,
    ID.targetDebug,
    ID.targetRelease,
  )}\t};
\trootObject = ${ID.project} /* Project object */;
}
`
}

function scheme(id: string): string {
  const reference = `<BuildableReference
            BuildableIdentifier = "primary"
            BlueprintIdentifier = "${ID.target}"
            BuildableName = "${id}.app"
            BlueprintName = "${id}"
            ReferencedContainer = "container:${id}.xcodeproj">
         </BuildableReference>`
  return `<?xml version="1.0" encoding="UTF-8"?>
<Scheme LastUpgradeVersion = "1600" version = "1.7">
   <BuildAction parallelizeBuildables = "YES" buildImplicitDependencies = "YES">
      <BuildActionEntries>
         <BuildActionEntry buildForTesting = "YES" buildForRunning = "YES" buildForProfiling = "YES" buildForArchiving = "YES" buildForAnalyzing = "YES">
         ${reference}
         </BuildActionEntry>
      </BuildActionEntries>
   </BuildAction>
   <LaunchAction buildConfiguration = "Debug" selectedDebuggerIdentifier = "Xcode.DebuggerFoundation.Debugger.LLDB" selectedLauncherIdentifier = "Xcode.DebuggerFoundation.Launcher.LLDB" launchStyle = "0" useCustomWorkingDirectory = "NO" ignoresPersistentStateOnLaunch = "NO" debugDocumentVersioning = "YES" debugServiceExtension = "internal" allowLocationSimulation = "YES">
      <BuildableProductRunnable runnableDebuggingMode = "0">
         ${reference}
      </BuildableProductRunnable>
   </LaunchAction>
   <ProfileAction buildConfiguration = "Release" shouldUseLaunchSchemeArgsEnv = "YES" savedToolIdentifier = "" useCustomWorkingDirectory = "NO" debugDocumentVersioning = "YES">
      <BuildableProductRunnable runnableDebuggingMode = "0">
         ${reference}
      </BuildableProductRunnable>
   </ProfileAction>
   <AnalyzeAction buildConfiguration = "Debug">
   </AnalyzeAction>
   <ArchiveAction buildConfiguration = "Release" revealArchiveInOrganizer = "YES">
   </ArchiveAction>
</Scheme>
`
}

function appFile(id: string): string {
  return `import SwiftUI

@main
struct ${id}App: App {
    var body: some Scene {
        WindowGroup {
            ContentView()
        }
    }
}
`
}

function contentView(name: string, polish: boolean): string {
  const hint = polish
    ? 'Edytuj ContentView.swift i zapisz, a zobaczysz zmianę w PlanetoIDE.'
    : 'Edit ContentView.swift and save to see the change in PlanetoIDE.'
  return `import SwiftUI

struct ContentView: View {
    @State private var count = 0

    var body: some View {
        VStack(spacing: 16) {
            Image(systemName: "sparkles")
                .font(.system(size: 48))
                .foregroundStyle(.tint)
            Text(verbatim: ${quoted(name)})
                .font(.largeTitle.bold())
            Text(verbatim: ${quoted(hint)})
                .foregroundStyle(.secondary)
            Button {
                count += 1
            } label: {
                Text(verbatim: "${polish ? 'Kliknięcia' : 'Taps'}: \\(count)")
            }
            .buttonStyle(.borderedProminent)
        }
        .multilineTextAlignment(.center)
        .padding()
    }
}

#Preview {
    ContentView()
}
`
}

function readme(name: string, id: string, polish: boolean): string {
  const lines = polish
    ? [
        `# ${name}`,
        '',
        `Aplikacja na iPhone'a (SwiftUI). Kod ekranu jest w \`${id}/ContentView.swift\`.`,
        '',
        '## Podgląd',
        '',
        '1. Zainstaluj Xcode 16 lub nowszy z App Store i uruchom go raz.',
        '2. W PlanetoIDE otwórz Live Preview, wybierz symulator i kliknij „Zbuduj i uruchom”.',
        '3. Po każdym zapisie pliku aplikacja buduje się ponownie.',
        '',
        '## Na własnym telefonie',
        '',
        `Otwórz \`${id}.xcodeproj\` w Xcode, w „Signing & Capabilities” wybierz swój zespół i zmień \`com.example\` w identyfikatorze na własny.`,
      ]
    : [
        `# ${name}`,
        '',
        `An iPhone app (SwiftUI). The screen is in \`${id}/ContentView.swift\`.`,
        '',
        '## Preview',
        '',
        '1. Install Xcode 16 or newer from the App Store and start it once.',
        '2. In PlanetoIDE open Live Preview, choose a simulator and click "Build and Run".',
        '3. The app is built again every time you save a file.',
        '',
        '## On your own phone',
        '',
        `Open \`${id}.xcodeproj\` in Xcode, choose your team in "Signing & Capabilities" and replace \`com.example\` in the identifier with your own.`,
      ]
  return `${lines.join('\n')}\n`
}

/** Paths (with `/`) and contents of the files. */
export function swiftuiTemplate(name: string, polish: boolean): Readonly<Record<string, string>> {
  const id = swiftIdentifier(name)
  const assets = `${id}/Assets.xcassets`
  return {
    [`${id}.xcodeproj/project.pbxproj`]: projectFile(name, id),
    [`${id}.xcodeproj/xcshareddata/xcschemes/${id}.xcscheme`]: scheme(id),
    [`${id}/${id}App.swift`]: appFile(id),
    [`${id}/ContentView.swift`]: contentView(name, polish),
    [`${assets}/Contents.json`]: json({ info: INFO }),
    [`${assets}/AccentColor.colorset/Contents.json`]: json({
      colors: [{ idiom: 'universal' }],
      info: INFO,
    }),
    [`${assets}/AppIcon.appiconset/Contents.json`]: json({
      images: [{ idiom: 'universal', platform: 'ios', size: '1024x1024' }],
      info: INFO,
    }),
    '.gitignore': '.DS_Store\nxcuserdata/\n*.xcuserstate\nDerivedData/\nbuild/\n',
    'README.md': readme(name, id, polish),
  }
}
