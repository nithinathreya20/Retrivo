/**
 * Red count of new items. Renders nothing unless something new arrived
 * (count > 0). Hidden from screen readers: the link says it with withNewCount().
 */
export default function NewBadge({ count }) {
  if (!count) return null;
  return (
    <span
      data-testid="nav-badge"
      aria-hidden="true"
      className="ml-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1.5 text-xs font-semibold leading-none text-white"
    >
      {count > 99 ? '99+' : count}
    </span>
  );
}
