# D-013 - Initial estimator fallback is 60 seconds with fewer than 3 observations.

**Status** AGREED

## Rationale and implementation rule

With 3+ observations, use median of latest 10 valid durations.
