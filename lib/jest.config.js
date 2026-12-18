export default {
  preset: "ts-jest/presets/js-with-ts",
  testEnvironment: "node",
  // these dependencies are published as ES modules
  transformIgnorePatterns: [
    "node_modules/(?!(@ryohey/sf2parser|midifile-ts)/)",
  ],
  transform: {
    "^.+\\.[tj]s$": ["ts-jest", { tsconfig: { allowJs: true } }],
  },
}
