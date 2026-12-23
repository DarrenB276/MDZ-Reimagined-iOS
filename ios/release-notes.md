**MDZ+ Expansion 3.0.0-mp29a for iPhone / iPad** (unsigned .ipa: sign it when you install it, see the README).

- Two apps: `MDZ-Reimagined-3.0.0-mp29a-iOS-unsigned.ipa` (with the shader / lighting) and `...-iOS-NoShader-unsigned.ipa` (no shader: for older or slower devices). Both play on every 3.0.0-mp29a server.
- **Sound on iOS fixed:** iPhone / iPad Safari cannot play the game's .ogg sounds. Every sound and music file now also ships as .m4a (AAC) and the game picks the format the device can play, including the sounds a saved game restores. The audio unlocks on your first tap (iOS rule).
- The same game as the Android APK and the PC build, file for file. Built here by GitHub Actions from `www/` unchanged (the no-shader app = `www/` with the two shader files removed by `ios/tools/strip-shader.cjs`); the build fails if a single game file differs from the release.
- What's new: `www/changelog.txt`.
