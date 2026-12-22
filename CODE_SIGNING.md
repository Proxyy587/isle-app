# Code signing policy

The full policy, including uninstall steps: <https://www.isleapp.site/code-signing/>

- **Status:** Windows installers are not signed yet; an application to SignPath Foundation is being prepared. macOS builds are self-signed and not notarized. Updates carry Isle's own signature on every system.
- **Once approved:** "Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org)".
- **Builds:** GitHub Actions builds every release from this repository ([release.yml](.github/workflows/release.yml)).
- **Committers, reviewers and approvers:** [@Proxyy587](https://github.com/Proxyy587). Changes from others are reviewed before merge, and each signing request is approved by hand.
- **Privacy:** <https://www.isleapp.site/privacy/>
