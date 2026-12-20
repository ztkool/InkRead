interface LogoProps {
  size?: number;
  className?: string;
}

export function Logo({ size = 34, className = '' }: LogoProps) {
  return (
    <span
      className={`logo-mark ${className}`.trim()}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 40 40" fill="none">
        <path
          d="M8.2 11.3c4.5-1.5 8.4-.9 11.8 1.8 3.4-2.7 7.3-3.3 11.8-1.8v16.9c-4.5-1.5-8.4-.9-11.8 1.8-3.4-2.7-7.3-3.3-11.8-1.8V11.3Z"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinejoin="round"
        />
        <path
          d="M20 13.4v16.4"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <path
          d="M12.6 16.2c1.8-.2 3.2.3 4.4 1.2M12.6 20.2c1.8-.2 3.2.3 4.4 1.2M23 17.4c1.2-.9 2.6-1.4 4.4-1.2M23 21.4c1.2-.9 2.6-1.4 4.4-1.2"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}
