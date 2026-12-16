/**
 * Red dot marking a section with something new. Renders nothing unless
 * something arrived (count > 0). Hidden from screen readers: the link says it
 * with withNewMark().
 */
export default function NewBadge({ count }) {
  if (!count) return null;
  return (
    <span
      data-testid="nav-badge"
      aria-hidden="true"
      className="ml-2 inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-red-600"
    />
  );
}
