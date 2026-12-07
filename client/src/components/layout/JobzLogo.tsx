export function JobzLogo({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 120 40"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="Jobz"
      role="img"
    >
      {/* Three chevrons, light to dark amber: work moving forward */}
      <g
        fill="none"
        strokeWidth="5.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M4 9 L14 20 L4 31" stroke="#fcd34d" />
        <path d="M15 9 L25 20 L15 31" stroke="#f59e0b" />
        <path d="M26 9 L36 20 L26 31" stroke="#d97706" />
      </g>
      <text
        x="44"
        y="30"
        fontFamily="DM Sans, -apple-system, sans-serif"
        fontWeight="800"
        fontSize="30"
        letterSpacing="-1.2"
        fill="currentColor"
      >
        jobz
      </text>
    </svg>
  );
}
