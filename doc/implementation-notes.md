# Data Lab — Implementation Notes

See the [model](model.md) for the equations, inclusion rules and interpretation
of the results.

## Architecture

`src/common/model/` holds immutable dataset edits, formula evaluation, parsing,
regression and export. `DataLabModel` owns the active analysis. `GraphView`
owns axis scales and view intervals. `RunWorkspace` snapshots the active run
through `RunControls` when switching or saving. `DataLabScreenView` puts
the editable table beside the plots and range controls, with the fit chooser,
results and comparison controls on the right.

## Key design decisions

- Gather column values, exclusions, selection, model and uncertainties in
  `fitInputsProperty`. Only that property drives `inclusionProperty`, which
  alone drives `fitProperty`. Batch related edits so one import triggers one
  fit. Keep unchanged numeric arrays when recalculating formulas. Views
  displaying a name or unit must also observe the column itself.
- A surviving column can change index. Use `xColumnReplacedEmitter` and
  `yColumnReplacedEmitter` for state in column units. Replacing x clears
  the selection. Replacing y drops just the rectangle's y limits. Either
  replacement or a table edit clears the pinned comparison.
- Store selection bounds in data units. Keep zoom separate so log scales,
  pan and auto scale never affect fit inputs. `PlotNode` previews a range
  until release for iterative models with more than 150 valid pairs.
- `fitModel` in `leastSquares.ts` dispatches to the polynomial or transformed
  predictor solver, `solveExponential` or the profiled curve solver. Scale
  weighted rows and responses by `min(σ)/σᵢ` and restore the absolute scale
  in the covariance. Use `FitSuccess.predict` in the plot and CSV to avoid
  cancellation from expanding a polynomial at large x. Preserve missing
  statistics as `null` in `fitText.ts`.

## Editing and import

`decodeText.ts` handles UTF-16 byte-order marks, UTF-8 and a Windows-1252
fallback. `parseTable.ts` distinguishes delimiters before interpreting
decimal commas, skips preambles and recognizes header and units rows.
`reviewImport.ts` offers corrections when a column contains no numbers.

`DataTableNode` pages 1000 rows at a time. Plot and fit use all pages.
Rebuild inputs when the page, shape or formula layout changes, including
same-size run switches. Otherwise patch text without overwriting the
focused edit. On a block paste, suppress the pending blur commit so
`pasteBlock` creates one undo step. Recalculate neighbour-dependent formulas
after deleting rows. A referenced source column cannot be removed.

## Runs and recovery

Table history holds up to 100 edits. Opening a run starts a fresh history.
Reset All preserves the table and history while clearing the selection,
pin and uncertainty choice and returning to a linear fit.

Version 2 JSON sessions contain all runs and the active index. Validate
datasets, formulas, indices and ranges before applying them. Version 1
opens as a single run and `weightedLinear` migrates to `linear`. Restore
pinned settings first to compute the comparison, then compute the active
fit. Store settings instead of serialized solver results.

Browser recovery uses the same encoding but clears ranges and pins on
reload. Zoom is recomputed. A failed save attempts to remove the stale
copy and warns once. `?showResiduals=false` changes the initial preference
(default true). A restored run can supply its own visibility.

## Graphs and accessibility

`GraphView` fits automatic y to the visible x interval. Residuals share x
and have their own linear y scale. `GraphGestures` attaches both pointers
during a pinch to prevent an accidental selection. Wheel zoom anchors at
the pointer, dragging an axis pans it and Shift-drag pans the main plot.

The range handles use arrows for adjacent distinct x values, Shift+arrows
for 1% of the axis span, Page Up/Down for ten points and Home/End for the
extremes. Keep focused handles visible through updates. `RangeControls`
uses exact untouched bounds and keeps a pending y bound until its partner
is entered. Auto scale and Zoom to range provide keyboard framing.

Native inputs and dialogs allow clipboard and text editing. The table,
selectors and range fields participate in browser Tab order outside
Scenery's `pdomOrder`. Check both paths when changing layout. Inclusion
uses filled versus hollow symbols and table marks in addition to colour.

## Smart Cart capture

`src/common/sensors/pascoSmartCart.ts` configures the Smart Cart's periodic
sampler (`0x01` sample period in microseconds on sensor channels and `0x06`
start-sampling on device service `0`), decodes signed little-endian encoder
increments from streamed packets (`sequence < 0x20`) on characteristic `4` of
position service `3`, acknowledges every eight packets on characteristic `5`,
and sends `0x07` on stop. `capturePasco.ts` anchors sample 0 at time and
position zero, sums subsequent increments at `0.09895 / 816` m per count on
the cart's 100 ms clock, and enforces a 2 s stream watchdog and 6000-sample
limit. Saving opens a new run.

## Testing

- `tests/common/model/leastSquares.test.ts` compares Norris, Pontius, NoInt1
  and NoInt2 with NIST values to nine significant digits. It also checks
  known-σ errors with zero residual degrees of freedom. `curveModels.test.ts`
  compares nonlinear fits with SciPy. `rangeAnalysis.test.ts` covers
  repeated x values and unavailable statistics.
- `tests/data-lab/model/DataLabModel.test.ts` counts fits per edit and checks
  column identity through undo. `workspace.test.ts` and `sessionFile.test.ts`
  cover run switching, storage and validation.
- `tests/browser/workflow.spec.ts` exercises range gestures and typing, pinch,
  imports, table editing, logarithmic axes, pinning, session recovery, CSV
  and PNG downloads and Smart Cart capture with a simulated GATT device.
