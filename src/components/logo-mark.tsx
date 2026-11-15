export function LogoMark({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <rect width="32" height="32" rx="8" fill="#b45309" />
      <rect x="8.5" y="6.5" width="15" height="19" rx="1.8" fill="#fbf7ef" />
      <path
        d="M12 12h8M12 16h8M12 20h5"
        stroke="#b45309"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}
