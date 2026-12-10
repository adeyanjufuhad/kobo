/** A loading block in --mist. No spinners on their own (SCREENS.md). */
export function Skeleton({
  width = "100%",
  height = 20,
}: {
  width?: number | string;
  height?: number;
}) {
  return <span className="ui-skeleton" style={{ width, height }} aria-hidden="true" />;
}
