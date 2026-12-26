# Cluster functions (from TheoneLT83/Cluster-apps)

**Cluster functions** puts the CarPlay / Android Auto map (Waze, Apple Maps, Google Maps) on the instrument cluster,
fullscreen between BMW's dials, with the real speed, pages switched with the BC button (Now playing, tyre pressure
and temperatures, trip and powertrain, power and torque), an info bar under the map and a green-light alert. It has
Romanian.

This folder carries it unchanged, so this repository is one MGU Store source for everything:

| Component | Version | What it is |
|---|---|---|
| `robertn_waze_cluster` (Cluster functions) | 0.11.0 | the app: [`robertn_waze_cluster/`](robertn_waze_cluster) is its package exactly as released; the Store packs it on the head unit with [`tools/build.js`](tools/build.js) into the same bytes as the release |
| `cluster-render` | 0.11.1 | the cluster renderer (tool) |
| `waze-on-cluster` | 0.21.3 | the phone's map on the cluster (tool) |
| `turn-view` | 0.8.8 | the front camera view (tool, off until switched on; a requirement of the app) |

The tools in [`prebuilt/`](prebuilt) are the release packages unpacked; each file's sha256 is checked against its
`component.json`. `mgu-render` (the Store's renderer) and `mgu-inputgate` come from the MGU Store's own source.

Source: [TheoneLT83/Cluster-apps](https://github.com/TheoneLT83/Cluster-apps) (catalog of 26 Dec 2026), built on
[robertnisipeanu/idrive-apps](https://github.com/robertnisipeanu/idrive-apps). License: **GPL-3.0-or-later**
(the app's and the tools' own `LICENSE` files are kept); the full source is in those repositories.
`tools/oap_pack.js` and `tools/build.js` are Robert Nisipeanu's (GPL-3.0-or-later).

It cannot be installed beside Cockpit+: both use `cluster-render` and `waze-on-cluster`, in other versions.
