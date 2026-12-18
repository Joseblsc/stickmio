/**
 * Pure layout math helpers for TV anchored vertical row scrolling.
 * Keeps every focused row aligned to the same top anchor position below the
 * fixed top strip (hero banner on Home, search/genre bar on Discover).
 */

export function computeRowScrollOffset(
  rowLayoutY: number,
  topInset: number,
): number {
  if (!Number.isFinite(rowLayoutY) || !Number.isFinite(topInset)) {
    return 0;
  }
  return Math.max(0, Math.round(rowLayoutY - topInset));
}

export function computeScrollPaddingBottom(
  viewportHeight: number,
  rowHeight: number,
  minPaddingBottom: number,
): number {
  if (
    !Number.isFinite(viewportHeight) ||
    !Number.isFinite(rowHeight) ||
    viewportHeight <= 0 ||
    rowHeight <= 0
  ) {
    return Math.max(0, Math.round(minPaddingBottom));
  }
  const requiredTrailingSpace = viewportHeight - rowHeight;
  return Math.max(
    Math.round(minPaddingBottom),
    Math.round(requiredTrailingSpace),
  );
}
