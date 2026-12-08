## Summary

<!-- 1-3 bullets describing what changes and why -->

## Scope

- [ ] Bug fix
- [ ] New feature
- [ ] Refactor
- [ ] Documentation
- [ ] Breaking change

## Testing

<!-- How was this verified? Include commands run, outputs, screenshots if relevant. -->

- [ ] `npm run lint` and `npm run typecheck` pass
- [ ] `npm run test:golden` passes; a change to its approved output is explained above, item by item
- [ ] `npm run test:changed -- main` passes (the tests the branch's change reaches; in a fork whose `main` is behind, `upstream/main`)
- [ ] A new test is a reproduction of a fixed serious bug or a verdict (CONTRIBUTING.md, *Tests*); no other net test lines

## Changelog

- [ ] I added an entry to `CHANGELOG.md` under the next version (Keep a Changelog: Added / Changed / Fixed / Security)
