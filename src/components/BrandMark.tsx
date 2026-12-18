export function BrandMark({
  className = "w-7 h-7",
  inverted = false,
}: {
  className?: string;
  inverted?: boolean;
}) {
  const bg = inverted ? "#F7F5F0" : "#181816";
  const stroke = inverted ? "#181816" : "#F7F5F0";
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="32" height="32" rx="7" fill={bg} />
      <polygon
        points="16,5.5 21.2,8.5 21.2,14.5 16,17.5 10.8,14.5 10.8,8.5"
        stroke={stroke}
        strokeWidth="1.6"
        fill="none"
      />
      <polygon
        points="10.8,14.5 16,17.5 16,23.5 10.8,26.5 5.6,23.5 5.6,17.5"
        stroke={stroke}
        strokeWidth="1.6"
        fill="none"
      />
      <polygon
        points="21.2,14.5 26.4,17.5 26.4,23.5 21.2,26.5 16,23.5 16,17.5"
        stroke={stroke}
        strokeWidth="1.6"
        fill="none"
      />
      <polygon
        points="16,13.3 18.8,14.9 18.8,18.1 16,19.7 13.2,18.1 13.2,14.9"
        fill="#C23E1B"
      />
    </svg>
  );
}
