# OKF Diagrams - best practices

The design rules the renderer encodes, and the knobs to reach for when a
diagram reads badly. Validated on production architecture canvases (50-80
edges) and a 145-node stress case; `okf diagram --verify` asserts the
mechanical parts per diagram.

## The contract

1. **Structure is authored, arrows are routed - never the reverse.** You own
   placement through rows / columns / grids / clusters / ranks and the ORDER
   of children. The router owns paths: orthogonal elbows, obstacle avoidance,
   spread ports, separated lanes. If an arrow looks wrong, fix the STRUCTURE
   (ordering, grouping) before reaching for hints.
2. **No colors, no coordinates, no CSS in sources.** Color = semantic role,
   themed centrally (dark + light). A diagram that needs a special color is a
   diagram missing a legend entry.
3. **Flows read left->right / top->down. Inventories carry no internal
   arrows.** A cluster is a list of things that live together; a flow is a
   chain of numbered steps. Do not mix the two in one container.
4. **FK / hierarchy diagrams: rank by depth, every arrow points up**
   (`ranks` + `rankrow`, edges `@tb`). Uniform direction is what makes a
   40-edge relationship graph readable.
5. **Labels are chips that never cover content.** The renderer slides them
   along the edge, beside it, or above it; when a corridor is too tight for
   the label, WIDEN THE CORRIDOR (`rowT(110):`) or shorten the label - the
   box's own text often already says it.
6. **A legend is part of the diagram**, not a caption. One entry per role in
   use, plus the flow/FK line samples.

## Escalation ladder when something reads badly

Reach for these in order - each step is more manual than the last:

1. Reorder children so connected things face each other.
2. Regroup (move a box into the column/rank its edges want).
3. `spacer` to push apart, `gap` (`rowT(110):`) to widen corridors.
4. Side hints `@<exit><enter>` when the automatic side is wrong.
5. `nudge=DX,DY` - last resort, a visual offset that survives reflow.
   If you need more than a handful of nudges, the structure is wrong.

## Interaction rules (encoded in the runtime)

- Hover spotlights an element's edges; everything else dims. Dense diagrams
  are DESIGNED to be read by hovering - do not thin real edges to fake
  simplicity.
- Drag anywhere pans; a plain click edits text in place (exploration only -
  the source is the truth). Doc mode gets native scroll and selection.
- The static render must be readable without any interaction: progressive
  enhancement, never dependence.

## Verification is part of authoring

- `okf diagram --verify` proves: every edge drawn, no NaN geometry, no arrow
  through a box, no label covering a card. Run it after non-trivial edits;
  precommit already rebuilds artifacts and blocks broken sources.
- The guarantees are asymmetric by design: PATHS are guaranteed by the
  router; LABELS are best-effort with a fallback - which is exactly why
  verify exists. A verify failure is an authoring signal (tight corridor,
  overlong label), not a renderer bug to work around.

## Compared to Excalidraw's elbow arrows

Excalidraw's build (plus.excalidraw.com/blog/building-elbow-arrows-part-one,
-part-two) independently converged on the same core: A* with Manhattan
distance + a bend penalty on a NON-UNIFORM grid built from shape corners and
endpoint headings, with shapes as exclusion zones and arrowheads entering
perpendicular. Where the two systems differ is scope, and the differences are
instructive:

- Excalidraw routes ONE arrow between TWO shapes, live at 120Hz while
  dragging. We route a whole diagram at build time: every box is an obstacle
  for every edge, ports spread across shared sides, lanes keep parallel runs
  apart, labels get placed, and the result is mechanically verified. Build
  time buys global quality that per-frame routing cannot afford.
- We PRE-commit each edge to a side and port before routing; Excalidraw
  derives headings during the search. Pre-committed perpendicular stubs
  eliminate their "proper orientation" heuristics class entirely.
- Adopted from their write-up: BACKWARD-VISIT PREVENTION - the A* state
  tracks the incoming 4-way direction and 180-degree reversals are
  prohibited, so spike/double-back routes are structurally impossible, not
  merely expensive.
- Their part-three feature (user-fixed segments) maps to our source-level
  knobs (@side hints, gap, nudge) - control lives in the committed source,
  not in a drag interaction, because our sources are the reviewed truth.

Further reading they recommend, seconded: redblobgames.com/pathfinding
(A* intuition), Wybrow/Marriott/Stuckey "Orthogonal Connector Routing".

## Sizing guidance

- A section over ~40 boxes wants splitting or a cluster inventory.
- Fan-ins are fine (24 edges into one box verify clean - ports spread), but
  consider whether a table card with field endpoints says it better.
- Long chains: break at 5-6 steps per row; the wrap arrow routes through the
  gutter automatically.
