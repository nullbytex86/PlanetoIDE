import { describe, expect, it } from 'vitest'
import { swiftIdentifier, swiftuiTemplate } from '../../../src/main/workspace/swiftui-template'

describe('swiftIdentifier', () => {
  it.each([
    ['my first app', 'MyFirstApp'],
    ['Żółta łódź', 'ZoltaLodz'],
    ['2048', 'App2048'],
    ['SwiftUI', 'SwiftUIApp'],
    ['日本', 'MyApp'],
  ])('turns %s into %s', (name, expected) => expect(swiftIdentifier(name)).toBe(expected))
})

describe('swiftuiTemplate', () => {
  const files = swiftuiTemplate('Żółta "łódź"', true)
  const project = files['ZoltaLodz.xcodeproj/project.pbxproj'] ?? ''

  it('names every file after the app', () => {
    expect(Object.keys(files)).toEqual([
      'ZoltaLodz.xcodeproj/project.pbxproj',
      'ZoltaLodz.xcodeproj/xcshareddata/xcschemes/ZoltaLodz.xcscheme',
      'ZoltaLodz/ZoltaLodzApp.swift',
      'ZoltaLodz/ContentView.swift',
      'ZoltaLodz/Assets.xcassets/Contents.json',
      'ZoltaLodz/Assets.xcassets/AccentColor.colorset/Contents.json',
      'ZoltaLodz/Assets.xcassets/AppIcon.appiconset/Contents.json',
      '.gitignore',
      'README.md',
    ])
  })

  it('escapes the name where it is shown', () => {
    expect(project).toContain('INFOPLIST_KEY_CFBundleDisplayName = "Żółta \\"łódź\\"";')
    expect(files['ZoltaLodz/ContentView.swift']).toContain('Text(verbatim: "Żółta \\"łódź\\"")')
    expect(project).toContain('PRODUCT_BUNDLE_IDENTIFIER = com.example.zoltalodz;')
  })

  it('refers only to objects that the project has', () => {
    const defined = new Set(
      [...project.matchAll(/^\t\t(A1\w{22})(?: \/\*.*\*\/)? = \{$/gm)].map(([, id]) => id),
    )
    const used = new Set([...project.matchAll(/\bA1\w{22}\b/g)].map(([id]) => id))
    expect(defined.size).toBe(15)
    expect([...used].filter((id) => !defined.has(id))).toEqual([])
    expect(files['ZoltaLodz.xcodeproj/xcshareddata/xcschemes/ZoltaLodz.xcscheme']).toContain(
      'BlueprintIdentifier = "A10000000000000000000006"',
    )
  })

  it('has balanced brackets', () => {
    const count = (character: string) => project.split(character).length
    expect(count('{')).toBe(count('}'))
    expect(count('(')).toBe(count(')'))
  })
})
