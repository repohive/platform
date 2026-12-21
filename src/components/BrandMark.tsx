export function BrandMark({
  className = "w-7 h-7",
  inverted = false,
}: {
  className?: string;
  inverted?: boolean;
}) {
  // 7-facet RepoHive mark: six outer wedge facets around a vermilion hexagonal core.
  const facet = inverted ? "var(--rh-contrast-fg)" : "var(--rh-ink)";
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <g fill={facet}>
        <polygon points="20.43,9.36 23.96,15.49 29.86,15.49 29.86,8.00 23.37,4.26" />
        <polygon points="16.00,0.00 9.52,3.74 12.46,8.85 19.54,8.85 22.48,3.74" />
        <polygon points="8.63,4.26 2.14,8.00 2.14,15.49 8.04,15.49 11.57,9.36" />
        <polygon points="2.14,16.51 2.14,24.00 8.63,27.74 11.57,22.64 8.04,16.51" />
        <polygon points="9.52,28.26 16.00,32.00 22.48,28.26 19.54,23.15 12.46,23.15" />
        <polygon points="23.37,27.74 29.86,24.00 29.86,16.51 23.96,16.51 20.43,22.64" />
      </g>
      <polygon points="23.04,16.00 19.52,9.90 12.48,9.90 8.96,16.00 12.48,22.10 19.52,22.10" fill="#C23E1B" />
    </svg>
  );
}
