# n8n-nodes-converge

n8n nodes for [Converge](https://next.converge.ing) (the IFC-only app: `ifc-converge` + `ifc-hub`).
They are not for converge.ing, which has a different API: use
[`n8n-nodes-converge-speckle`](https://github.com/bau-tech/n8n-nodes-converge-speckle) for that.

## Install

In n8n, open **Settings > Community Nodes > Install** and enter `n8n-nodes-converge`.

To run it from source instead, on the machine that runs n8n (Node.js 20.19 or newer):

```bash
mkdir -p ~/n8n-custom-nodes && cd ~/n8n-custom-nodes
git clone https://github.com/bau-tech/n8n-nodes-converge.git
cd n8n-nodes-converge
npm install
npm run build
```

Set `N8N_CUSTOM_EXTENSIONS` to the full path of the `n8n-custom-nodes` folder and restart n8n.

## Set up

1. In Converge, create an API token under your account's **API tokens**. It starts with `ifch_`
   and is shown once.
2. In n8n, add a **Converge API** credential with the base URL (`https://next.converge.ing`) and the token.

The nodes can do exactly what the token's owner can do. Issue operations need a role on the project,
even for a server admin who can see the project in lists. Use a separate account with only the
project roles a workflow needs.

## Converge node

| Resource  | Operations |
|-----------|------------|
| Project   | Get, Get Many, Get Members, Get Workspaces |
| Model     | Get Many, Get Status, Get Summary, Get Type Counts, Get Elements, Get Element, Get Property Names, Aggregate, Compare Versions |
| Document  | Get, Get Many, Get Versions, Get History, Upload, Upload Version, Download, Move, Set Gate, Set Suitability |
| Drawing   | Generate, Get Job, Get Many, Get Register |
| Issue     | Get, Get Many, Create, Update, Get Comments, Add Comment |
| IDS Check | Get Many, Upload, Run Check, Get Runs, Get Run |
| Classification | Get Summary, Get Code Lists, Get Codes, Get Rules, Match Rules, Apply Rules, Make IDS From Rules, Set Document Code |
| Clash     | Get Runs, Get Run, Review Clashes |
| Report    | Get Types, Generate |

A model is an IFC file among the project's documents: upload the file with **Document > Upload**,
then Converge processes it.

The node can also be used as a tool by an n8n AI Agent. Some operations change project records
(Move, Set Gate, Review Clashes), so choose which ones an agent gets.

## Converge Trigger

Starts as soon as Converge reports a change: documents (new, new version, status, sign-off), models
that finished processing, issues created or updated, new notifications, new models and new projects.
A new comment counts as an issue update.

Publishing the workflow registers a webhook in Converge, and unpublishing removes it. Converge has
to be able to reach your n8n webhook address, and only a server admin may use an address in a
private network. Each call is signed, and the node checks the signature.

**Drawing Changed** is the document event limited to generated drawings, by default only their
PDFs. Deleted files are not reported.

**New Model** fires once when an IFC file is added to the project, not for its later versions.
**New Project** needs no project: it fires when you are given a role on one, whether you created it
or somebody added you.

## Drawings

Generate draws floor plans, ceiling plans, sections, elevations and door and window schedules of a
model into the project's Drawings folder, as PDF sheets with DXF or CSV files. By default the node
waits for the job to finish. Converge keeps job progress in memory, so a job ID is lost when the
server restarts.

## Classification

Code lists and mapping rules are set up in Converge. The node reads them and runs them against a
model. **Apply Rules** only previews the changes unless **Preview Only** is turned off, which saves
a new model version.

## Not covered

- Creating or changing code lists and mapping rules.
- Starting a clash check: Converge runs clash detection in the browser, so n8n can only read and
  review saved runs.
- Deleting documents, issues or projects (left out on purpose).

## Develop

```bash
npm install
npm run lint
npm test
```

After `npm run build`, restart n8n to pick up changes.
