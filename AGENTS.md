# Agent rules for Marie CETYS

For changes to the PIENSE II study flow, read [Uso](README.md#uso). Distinguish the suggested daily lesson from optional practice.

Use [Desarrollo](README.md#desarrollo) for local work and [Material](README.md#material) for content sources. Follow the release order below for every change.

## Push, deploy, and merge

The user authorizes deployment and merge as part of each change to this repository.

- For each change, run the required checks (`npm run check`), commit the change, and push the topic branch.
- Open a pull request to `main`. Run `./scripts/deploy.sh` from the pushed branch. Verify the release at `https://piensa.musel.dev/` and `https://math.musel.dev/piensa/`.
- Merge the pull request into `main` after deployment verification and any required pull request checks pass.
