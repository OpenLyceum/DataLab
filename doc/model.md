# Data Lab — Model

The [implementation notes](implementation-notes.md) describe how the table, plots and
exports stay in step.

## Overview

Students import a file, paste or type measurements, open the sample cart run
or capture Smart Cart readings. In the Data Lab workspace they choose columns,
select a region, fit one of 19 equations and inspect residuals. A successful
fit over a selected range can be pinned for comparison. The residual graph
and CSV refer to the current fit. A session file saves all named runs.

## Which points count

A blank or nonnumeric cell is missing. A cell such as `1,234` is a decimal or a
grouped thousand according to the rest of its column, then of the table; when
neither says, the program asks. Units from headers or a units row are
editable labels. The program neither checks dimensions nor converts values.

A fit uses finite x–y pairs inside the selected x interval and, for a rectangle,
the selected y interval. Both bounds count. With no selection the whole table
is eligible. Manually excluded rows stay out. Repeated x values count separately,
even when the rows are unsorted. Two other filters apply.

- Both power models and the natural logarithm require positive x. Unshifted
  reciprocal models need a finite reciprocal predictor, excluding zero.
- Choosing a y-uncertainty column requires a finite, positive standard
  uncertainty $\sigma_i$ on each included row, in y units.

Filled points are included and hollow points are outside the fit. Zoom, pan
and base-10 log axes affect display only. Nonpositive values hidden on a log
axis can still enter a fit. CSV records inclusion in `in_fit`. A finite
`fit_value` can appear outside the selection, while `residual` is filled
only for included rows of a successful fit.

## Equations

The default is linear. The eight models linear in their fitted coefficients
are proportional ($Ax$), polynomials of degrees one through four with an
intercept, $A\ln x+B$, $A/x+B$ and $A/x^2+B$. The logarithmic intercept
combines any constant inside the log with an additive background.

The two-parameter exponential is $A\exp[k(x-x_0)]$, with $x_0$ fixed at the
smallest included x. Thus $A$ is the predicted y at that point and $k$ has
inverse x units. The other ten models are listed below.

| Model | Equation |
|---|---|
| Power | y = A·x^n + B |
| Power (no offset) | y = A·x^n |
| Inverse (shifted x) | y = A/(x − x₀) + B |
| Inverse square (shifted x) | y = A/(x − x₀)² + B |
| Exponential with background | y = A·exp(k·x) + y₀ |
| Inverse exponential | y = A·(1 − exp(−k·x)) + y₀ |
| Sine | y = A·sin(ω·x + φ) + C |
| Damped sine | y = A·exp(−k·x)·sin(ω·x + φ) + C |
| Sine series | y = C + Σₕ Aₕ·sin(h·ω·x + φₕ), for h = 1, 2, 3 |
| Gaussian | y = A·exp(−½·((x − μ)/σ)²) + y₀ |

In the shifted reciprocals $x_0$ is fitted. The plot separates the two
sides of the pole. Angular frequency is in radians per x unit. In the
Gaussian, σ denotes the curve width, independent of measurement uncertainty.

## Fitting and uncertainty

For $n$ included points, $p$ free parameters and $r_i=y_i-f(x_i)$, an
ordinary fit minimizes $\sum r_i^2$. A weighted fit minimizes
$\chi^2=\sum(r_i/\sigma_i)^2$. Both use residuals in the original y units.
For example, the exponential can use negative and zero observations even
though its starting estimate uses logarithms of magnitudes.

With $\nu=n-p>0$, the results can include the following statistics.

| Statistic | Meaning |
|---|---|
| RMSE | $\sqrt{\sum r_i^2/\nu}$ in y units, including for a weighted fit |
| R² | $1-\sum r_i^2/\sum(y_i-\bar y)^2$ for an unweighted fit with an additive constant and nonconstant y |
| Reduced χ² | $\chi^2/\nu$ for a weighted fit |

For ordinary fits the residual scatter sets the parameter uncertainty.
For weighted fits the supplied uncertainties set the absolute scale, without
rescaling by reduced χ². At $n=p$ only weighted fits can still give parameter
standard errors. None of the three statistics above is available then.
Displayed values follow the decimal place of the standard error rounded to
two significant figures. In a linear-in-parameters fit, scatter at the level of
floating-point rounding counts as zero, and the values are then shown without
an uncertainty.

The results flag one or two residual degrees of freedom. With at least three,
reduced χ² below 0.2 or above 3 prompts a warning. A high value may reflect
underestimated uncertainties or an unsuitable model. A low value can indicate
overestimated uncertainties.

## Numerical method

Linear fits use Householder QR on a scaled predictor, centred at its mean
when there is an intercept. The simple exponential uses Levenberg–Marquardt.
The other nonlinear fits use variable projection. QR solves the linear
coefficients at each trial shape and Nelder–Mead refines promising shapes,
more of them for a Gaussian, whose peak near the edge of the data has several
local minima. For models with a background the mean of y is subtracted first,
so a small signal on a large offset keeps correct uncertainties.
Parameter errors for nonlinear models use the local Jacobian. The harmonic
search limits the highest harmonic using the median gap between distinct
x values and caps the fundamental at 128 cycles over the included span.

## Range analysis and calculated columns

Range analysis uses finite pairs in the selection after manual exclusions.
It ignores the chosen model's domain and uncertainty filters. It reports
count, y extrema, mean, sample standard deviation where defined, an unweighted
linear slope and signed trapezoidal area. Only the area calculation sorts by
x and averages y at repeated x before joining distinct positions.

Calculated columns reference earlier columns (`C1`, `C2`, …) and work in
**table order**, independent of selection or exclusion. They recalculate on
edits and export as values.

`derivative(y, x)` is a central difference, `(y[i+1] − y[i−1]) / (x[i+1] − x[i−1])`.
The first and last rows use their one neighbour. A row is blank
when it or a neighbour is blank, or when the neighbours share an x.
`integral(y, x)` is the running trapezoid sum from the first usable row. Blank
rows are blank and do not interrupt the sum. Both take any expression as
arguments, so `derivative(derivative(C2, C1), C1)` is an acceleration. Deleting
a row recalculates calculated columns so neighbour-dependent formulas stay
accurate around the removed row.

## Sample cart run

`cart-ramp-then-level.csv` is synthetic: a cart released from rest on a ramp,
x = 0.30·t² for 0 ≤ t ≤ 1.5 s (a = 0.60 m/s²), then coasting on a level track,
x = 0.675 + 0.90·(t − 1.5), sampled at 20 Hz with 2 mm Gaussian noise. One line
through all of it gives a slope that is neither speed, and a residual graph that
curves. A quadratic over 0–1.5 s returns A ≈ 0.30 m/s² and a line over 1.5–3 s
returns ≈ 0.90 m/s, each with flat residuals.

## Simplifications and assumptions

Regression treats x as exact and assumes independent errors in y, of equal
size unless weighted. Correlated sensor samples can make standard errors
too small. A fit needs enough independent information to determine its
parameters. Equal transformed predictors, a rank-deficient design or failed
nonlinear convergence can prevent a result. A local minimum or an alias
can still give a plausible curve. The capture path has been checked with
a simulated Bluetooth device. Verify motion against known travel before
using a real cart's readings quantitatively.

## References

- The [sample generator](../scripts/generate-sample.ts) fixes the random seed
  at 20261112. Regenerate the synthetic CSV with `npm run generate:sample`.
- The [NIST StRD fixtures](../tests/fixtures/nist/README.md), downloaded
  2026-11-12, supply independent reference fits and the original download paths.
- [PASCO's Python library](https://github.com/PASCOscientific/pasco_python)
  is the reference for the Smart Cart channel.
