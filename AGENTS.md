# Agent rules for Marie CETYS

## Push, deploy, and merge

The user authorizes deployment and merge as part of each change to this repository.

- For each change, run the required checks (`npm run check`), commit the change, and push the topic branch.
- Open a pull request to `main`. Run `./scripts/deploy.sh` from the pushed branch. Verify the release at `https://piensa.musel.dev/` and `https://math.musel.dev/piensa/`.
- Merge the pull request into `main` after deployment verification and any required pull request checks pass.
